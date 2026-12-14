const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

const FONT_DIR = path.join(__dirname, 'src/assets/fonts');
const REGULAR_FONT = path.join(FONT_DIR, 'DejaVuSans.ttf');
const BOLD_FONT = path.join(FONT_DIR, 'DejaVuSans-Bold.ttf');
if (fs.existsSync(REGULAR_FONT)) GlobalFonts.registerFromPath(REGULAR_FONT, 'QuoteFont');
if (fs.existsSync(BOLD_FONT)) GlobalFonts.registerFromPath(BOLD_FONT, 'QuoteFont');

const FONT_FAMILY = 'QuoteFont';

const EMOJI_REGEX = /<a?:(\w+):(\d{17,20})>|([\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2700}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}\u{00A9}\u{00AE}])/gu;

const measureCanvas = createCanvas(4, 4);
const measureCtx = measureCanvas.getContext('2d');

function parseParts(text) {
  const parts = [];
  let lastIndex = 0;

  for (const match of text.matchAll(EMOJI_REGEX)) {
    const [full, id, unicode] = match;
    const index = match.index;

    if (index > lastIndex) {
      parts.push({ type: 'text', content: text.slice(lastIndex, index) });
    }

    if (id) {
      parts.push({ type: 'custom', id, animated: full.startsWith('<a:') });
    } else if (unicode) {
      parts.push({ type: 'unicode', char: unicode });
    }

    lastIndex = index + full.length;
  }

  if (lastIndex < text.length) {
    parts.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return parts;
}

function buildTokens(parts, fontSize, emojiSize) {
  measureCtx.font = `${fontSize}px ${FONT_FAMILY}`;
  const tokens = [];
  const spaceWidth = measureCtx.measureText(' ').width;

  for (const part of parts) {
    if (part.type === 'text') {
      for (const word of part.content.split(/\s+/)) {
        if (!word) continue;
        tokens.push({ type: 'word', text: word, width: measureCtx.measureText(word).width });
      }
    } else {
      tokens.push({ type: 'emoji', char: part.char, id: part.id, animated: part.animated, width: emojiSize });
    }
  }

  return { tokens, spaceWidth };
}

function wrapTokens(tokens, maxWidth, spaceWidth) {
  const lines = [];
  let line = [];
  let lineWidth = 0;

  for (const token of tokens) {
    const extra = (line.length ? spaceWidth : 0) + token.width;
    if (line.length && lineWidth + extra > maxWidth) {
      lines.push(line);
      line = [token];
      lineWidth = token.width;
    } else {
      line.push(token);
      lineWidth += extra;
    }
  }

  if (line.length) lines.push(line);
  return lines;
}

function fitQuote(text, maxWidth, maxLines, heightCapLines) {
  const effectiveMaxLines = Math.min(maxLines, heightCapLines || maxLines);

  for (const size of [34, 26, 22]) {
    const cap = size === 34 ? 2 : effectiveMaxLines;
    const { tokens, spaceWidth } = buildTokens(text, size, size);
    const lines = wrapTokens(tokens, maxWidth, spaceWidth);
    if (lines.length <= cap) {
      return { size, lines, spaceWidth, clamped: false };
    }
  }

  const size = 22;
  const { tokens, spaceWidth } = buildTokens(text, size, size);
  const all = wrapTokens(tokens, maxWidth, spaceWidth);
  const lines = all.slice(0, effectiveMaxLines);
  const clamped = all.length > effectiveMaxLines;
  if (clamped && lines.length) {
    measureCtx.font = `${size}px ${FONT_FAMILY}`;
    const last = lines[lines.length - 1];
    last.push({ type: 'word', text: '…', width: measureCtx.measureText('…').width });
  }
  return { size, lines, spaceWidth, clamped: true };
}

// Test cases
const testTexts = [
  "Hello world this is a test",
  "Short",
  "This is a longer sentence with multiple words that should wrap across lines",
  "Test with 😀 emoji",
  "Custom <:customEmoji:123456789012345678> emoji",
  "Mixed 😀 text <:custom:123456789012345678> and words",
  "A",
  "  Leading and trailing  ",
];

for (const text of testTexts) {
  console.log(`\n=== Input: "${text}" ===`);
  const parts = parseParts(text);
  console.log('Parts:', JSON.stringify(parts, null, 2));

  const { tokens, spaceWidth } = buildTokens(parts, 22, 22);
  console.log('Tokens:', JSON.stringify(tokens, null, 2));

  const lines = wrapTokens(tokens, 740, spaceWidth);
  console.log('Lines:', JSON.stringify(lines, null, 2));
  console.log('First line[0]:', JSON.stringify(lines[0]?.[0] || 'empty', null, 2));
}

// Now test actual drawing
console.log('\n\n=== DRAWING TEST ===');
const canvas = createCanvas(1000, 440);
const ctx = canvas.getContext('2d');

ctx.fillStyle = '#0F1016';
ctx.fillRect(0, 0, 1000, 440);

const raw = "This is a test quote with multiple words and 😀 emoji";
const parts = parseParts(raw);
const fitted = fitQuote(raw, 740, 5, 5);
const { size, lines, spaceWidth } = fitted;
const lineHeight = size * 1.22;

console.log('Fitted size:', size);
console.log('Lines count:', lines.length);
console.log('Line height:', lineHeight);

const HEADER_X = 174;
const TEXT_COLOR = '#FFFFFF';

ctx.textBaseline = 'top';
ctx.font = `${size}px ${FONT_FAMILY}`;
let baseline = 145;

for (let li = 0; li < lines.length; li++) {
  const line = lines[li];
  let cursor = HEADER_X;
  console.log(`\nLine ${li}:`);

  for (let ti = 0; ti < line.length; ti++) {
    const token = line[ti];
    if (ti > 0) cursor += spaceWidth;

    console.log(`  Token ${ti}: type=${token.type}, cursor=${cursor}, baseline=${baseline}, width=${token.width}`);

    ctx.globalAlpha = 1;
    ctx.fillStyle = TEXT_COLOR;

    if (token.type === 'word') {
      ctx.fillText(token.text, cursor, baseline);
      cursor += token.width;
    } else {
      // emoji - just draw placeholder
      ctx.fillText(token.char || '?', cursor, baseline);
      cursor += token.width;
    }
  }
  baseline += lineHeight;
}

const outPath = '/tmp/quote-test.png';
fs.writeFileSync(outPath, canvas.toBuffer('image/png'));
console.log(`\nSaved test image to ${outPath}`);