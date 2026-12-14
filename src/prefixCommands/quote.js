const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const { sendError } = require('../utils/ui.js');
const sharp = require('sharp');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const TEMPLATE_PATH = path.join(__dirname, '../assets/quote-template.png');
const EMOJI_CDN = 'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.0/img/apple/64/';
const EMOJI_CACHE_DIR = path.join(__dirname, '../../temp_downloads/emoji_cache');

const appleCache = new Map();
const avatarCache = new Map();
const cooldowns = new Map();
const COOLDOWN_MS = 5000;

const CANVAS_W = 1000;
const CANVAS_H = 440;
const CARD_X = 44;
const CARD_Y = 44;
const CARD_W = 912;
const CARD_H = 352;

const PAD_X = 32;
const AVATAR_SIZE = 72;
const DECO_SIZE = 88;
const HEADER_GAP = 16;
const NAME_SIZE = 24;
const TS_SIZE = 17;
const BODY_SIZE = 28;
const BODY_LINE = 36;

// Discord-proportioned reaction pill
const PILL_HEIGHT = 50;
const PILL_EMOJI = 32;
const PILL_AVATAR = 34;
const PILL_AVATAR_OVERLAP = 10;
const REACTION_GAP = 10;

// Reply bar
const REPLY_BAR_H = 28;
const REPLY_AVATAR = 20;

const FONT_DIR = path.join(__dirname, '../assets/fonts');
const REGULAR_FONT = path.join(FONT_DIR, 'DejaVuSans.ttf');
const BOLD_FONT = path.join(FONT_DIR, 'DejaVuSans-Bold.ttf');
if (fs.existsSync(REGULAR_FONT)) GlobalFonts.registerFromPath(REGULAR_FONT, 'QuoteFont');
if (fs.existsSync(BOLD_FONT)) GlobalFonts.registerFromPath(BOLD_FONT, 'QuoteFontBold');

if (fs.existsSync('/System/Library/Fonts/Supplemental/Georgia Bold Italic.ttf')) {
  GlobalFonts.registerFromPath('/System/Library/Fonts/Supplemental/Georgia Bold Italic.ttf', 'QuoteSerifBoldItalic');
} else if (fs.existsSync('/System/Library/Fonts/Supplemental/Times New Roman Bold Italic.ttf')) {
  GlobalFonts.registerFromPath('/System/Library/Fonts/Supplemental/Times New Roman Bold Italic.ttf', 'QuoteSerifBoldItalic');
} else if (fs.existsSync('/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman_Bold_Italic.ttf')) {
  GlobalFonts.registerFromPath('/usr/share/fonts/truetype/msttcorefonts/Times_New_Roman_Bold_Italic.ttf', 'QuoteSerifBoldItalic');
} else if (fs.existsSync('/usr/share/fonts/truetype/dejavu/DejaVuSerif-BoldItalic.ttf')) {
  GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSerif-BoldItalic.ttf', 'QuoteSerifBoldItalic');
} else if (fs.existsSync('/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf')) {
  GlobalFonts.registerFromPath('/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf', 'QuoteSerifBoldItalic');
}

const HAS_SERIF_BOLD_ITALIC = GlobalFonts.families.some(f => f.family === 'QuoteSerifBoldItalic');

// Italic + monospace fonts for inline Discord markdown
function registerFirst(candidates, family) {
  for (const p of candidates) {
    if (fs.existsSync(p)) { GlobalFonts.registerFromPath(p, family); return true; }
  }
  return false;
}
registerFirst([
  path.join(FONT_DIR, 'DejaVuSans-Oblique.ttf'),
  '/System/Library/Fonts/Supplemental/Arial Italic.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf',
], 'QuoteFontItalic');
registerFirst([
  path.join(FONT_DIR, 'DejaVuSans-BoldOblique.ttf'),
  '/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-BoldItalic.ttf',
], 'QuoteFontBoldItalic');
registerFirst([
  path.join(FONT_DIR, 'DejaVuSansMono.ttf'),
  '/System/Library/Fonts/Supplemental/Courier New.ttf',
  '/System/Library/Fonts/Menlo.ttc',
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
], 'QuoteMono');

// Sleek Discord-like sans (falls back to DejaVuSans for small-caps / Latin Ext)
registerFirst([
  path.join(FONT_DIR, 'Inter.ttf'),
  path.join(FONT_DIR, 'Inter-Regular.ttf'),
  '/System/Library/Fonts/Helvetica.ttc',
  '/System/Library/Fonts/SFNS.ttf',
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/usr/share/fonts/truetype/inter/Inter-Regular.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
], 'QuoteModern');

const FONT_FAMILY = 'QuoteFont';
const BOLD_FAMILY = GlobalFonts.families.some(f => f.family === 'QuoteFontBold') ? 'QuoteFontBold' : 'QuoteFont';
const ITALIC_FAMILY = GlobalFonts.families.some(f => f.family === 'QuoteFontItalic') ? 'QuoteFontItalic' : FONT_FAMILY;
const BOLD_ITALIC_FAMILY = GlobalFonts.families.some(f => f.family === 'QuoteFontBoldItalic') ? 'QuoteFontBoldItalic' : BOLD_FAMILY;
const MONO_FAMILY = GlobalFonts.families.some(f => f.family === 'QuoteMono') ? 'QuoteMono' : FONT_FAMILY;
// Font stack: modern sans first, DejaVuSans fallback for small-caps glyphs
const MODERN_FAMILY = GlobalFonts.families.some(f => f.family === 'QuoteModern') ? 'QuoteModern' : null;
const SANS_STACK = MODERN_FAMILY ? `"${MODERN_FAMILY}", "${FONT_FAMILY}"` : `"${FONT_FAMILY}"`;

// Resolve a canvas font string for a given inline style + size
function styleFont(style, size) {
  if (style.mono) return `${size}px "${MONO_FAMILY}"`;
  if (style.bold && style.italic) return `italic bold ${size}px "${BOLD_ITALIC_FAMILY}", "${BOLD_FAMILY}", ${SANS_STACK}`;
  if (style.bold) return `bold ${size}px "${BOLD_FAMILY}", ${SANS_STACK}`;
  if (style.italic) return `italic ${size}px "${ITALIC_FAMILY}", ${SANS_STACK}`;
  return `${size}px ${SANS_STACK}`;
}
const TIMESTAMP_FONT = `${TS_SIZE}px ${SANS_STACK}`;
const BODY_FONT = `${BODY_SIZE}px ${SANS_STACK}`;
const REACTION_COUNT_FONT = `bold 24px "${BOLD_FAMILY}", ${SANS_STACK}`;
const REACTION_MORE_FONT = `bold 18px "${BOLD_FAMILY}", ${SANS_STACK}`;

const measureCanvas = createCanvas(1, 1);
const measureCtx = measureCanvas.getContext('2d');

function hasMathBoldItalicSerif(str) {
  if (!str || typeof str !== 'string') return false;
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x1d400 && cp <= 0x1d537) return true;
  }
  return false;
}

function normalizeDisplayText(str) {
  if (!str || typeof str !== 'string') return '';
  return str.normalize('NFKC');
}

function resolveMentions(text, msg, guild) {
  if (!text || !guild) return text;
  return text
    .replace(/<@!?(\d{17,20})>/g, (_, id) => {
      const member = msg.mentions?.members?.get(id) || guild.members.cache.get(id);
      const user = msg.mentions?.users?.get(id);
      const name = member?.displayName || user?.globalName || user?.username || member?.user?.username || 'user';
      return `@${normalizeDisplayText(name)}`;
    })
    .replace(/<#(\d{17,20})>/g, (_, id) => `#${guild.channels.cache.get(id)?.name || 'channel'}`)
    .replace(/<@&(\d{17,20})>/g, (_, id) => `@${guild.roles.cache.get(id)?.name || 'role'}`);
}

// Perceived-luminance check: very dark role colors are unreadable on the dark
// card, so fall back to a light gray.
function readableRoleColor(hex, fallback = '#DCDDDE') {
  if (!hex || typeof hex !== 'string' || hex === '#000000') return fallback;
  const m = hex.replace('#', '');
  if (m.length !== 6) return fallback;
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum < 75 ? fallback : hex;
}

function getMemberNameStyle(member) {
  const colorRole = member?.roles?.color;
  const stops = [];
  if (colorRole?.colors) {
    const toHex = (n) => n != null && n !== 0 ? `#${(n >>> 0).toString(16).padStart(6, '0')}` : null;
    const primary = toHex(colorRole.colors.primaryColor);
    const secondary = toHex(colorRole.colors.secondaryColor);
    const tertiary = toHex(colorRole.colors.tertiaryColor);
    if (primary) stops.push(primary);
    if (secondary) stops.push(secondary);
    if (tertiary) stops.push(tertiary);
  }
  const solid = (member?.displayHexColor && member.displayHexColor !== '#000000')
    ? member.displayHexColor
    : null;
  return { stops, solid };
}

function makeNameFillStyle(ctx, style, x, width, fallbackColor) {
  if (style.stops.length >= 2) {
    const grad = ctx.createLinearGradient(x, 0, x + Math.max(1, width), 0);
    const stops = style.stops;
    stops.forEach((color, i) => grad.addColorStop(i / (stops.length - 1), color));
    return grad;
  }
  return style.solid || fallbackColor;
}

function codepointsOf(str, keepFe0f = false) {
  if (!str || typeof str !== 'string') return '';
  return [...str]
    .map((c) => c.codePointAt(0).toString(16).padStart(4, '0'))
    .filter((hex) => keepFe0f || hex !== 'fe0f')
    .join('-')
    .toLowerCase();
}

function codepointsWithFe0f(str) {
  if (!str || typeof str !== 'string') return '';
  return [...str]
    .map((c) => c.codePointAt(0).toString(16).padStart(4, '0'))
    .join('-')
    .toLowerCase();
}

async function loadAppleEmoji(char) {
  if (!char || typeof char !== 'string') return null;
  const key = codepointsOf(char);
  if (!key) return null;
  if (appleCache.has(key)) return appleCache.get(key);

  // Try the variant with fe0f kept first (e.g. 1f5e1-fe0f.png), then without (1f5e1.png)
  const withFe0f = codepointsWithFe0f(char);
  const withoutFe0f = key;
  const variants = withFe0f === withoutFe0f ? [withoutFe0f] : [withFe0f, withoutFe0f];

  let img = null;
  for (const variant of variants) {
    try {
      const diskPath = path.join(EMOJI_CACHE_DIR, `${variant}.png`);
      let buffer;
      if (fs.existsSync(diskPath)) {
        buffer = fs.readFileSync(diskPath);
      } else {
        const res = await axios.get(`${EMOJI_CDN}${variant}.png`, { responseType: 'arraybuffer', timeout: 8000 });
        buffer = Buffer.from(res.data);
        try { fs.mkdirSync(EMOJI_CACHE_DIR, { recursive: true }); fs.writeFileSync(diskPath, buffer); } catch { }
      }
      img = await loadImage(buffer);
      if (img) break;
    } catch {
      img = null;
    }
  }
  appleCache.set(key, img);
  return img;
}

async function loadRemoteImage(url) {
  if (!url || typeof url !== 'string') return null;
  if (avatarCache.has(url)) return avatarCache.get(url);
  let img = null;
  try { img = await loadImage(url); } catch { img = null; }
  avatarCache.set(url, img);
  return img;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function formatTimestamp(date) {
  const now = new Date();
  const timeStr = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  if (date.toDateString() === now.toDateString()) return `Today at ${timeStr}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday at ${timeStr}`;
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at ${timeStr}`;
}

const EMOJI_REGEX = /(\p{Extended_Pictographic}(?:\u200d\p{Extended_Pictographic}|\ufe0f)*)/gu;

function splitLineTokens(line) {
  const tokens = [];
  let last = 0;
  for (const match of line.matchAll(EMOJI_REGEX)) {
    if (match.index > last) tokens.push({ type: 'text', value: line.slice(last, match.index) });
    tokens.push({ type: 'emoji', value: match[0] });
    last = match.index + match[0].length;
  }
  if (last < line.length) tokens.push({ type: 'text', value: line.slice(last) });
  return tokens;
}

// Parse inline Discord markdown into styled spans: { text, style }
// style flags: bold, italic, mono, strike
function parseInline(text) {
  const spans = [];
  let buf = '';
  const flush = (style) => { if (buf) { spans.push({ text: buf, style: { ...style } }); buf = ''; } };
  const wrapInner = (inner, extra) => {
    for (const s of parseInline(inner)) spans.push({ text: s.text, style: { ...s.style, ...extra } });
  };

  let i = 0;
  while (i < text.length) {
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end !== -1) { flush({}); wrapInner(text.slice(i + 1, end), { mono: true }); i = end + 1; continue; }
    }
    if (text.startsWith('***', i)) {
      const end = text.indexOf('***', i + 3);
      if (end !== -1) { flush({}); wrapInner(text.slice(i + 3, end), { bold: true, italic: true }); i = end + 3; continue; }
    }
    if (text.startsWith('**', i)) {
      const end = text.indexOf('**', i + 2);
      if (end !== -1) { flush({}); wrapInner(text.slice(i + 2, end), { bold: true }); i = end + 2; continue; }
    }
    if (text.startsWith('~~', i)) {
      const end = text.indexOf('~~', i + 2);
      if (end !== -1) { flush({}); wrapInner(text.slice(i + 2, end), { strike: true }); i = end + 2; continue; }
    }
    if (text[i] === '*' || text[i] === '_') {
      const ch = text[i];
      const end = text.indexOf(ch, i + 1);
      if (end !== -1 && end > i + 1) { flush({}); wrapInner(text.slice(i + 1, end), { italic: true }); i = end + 1; continue; }
    }
    buf += text[i];
    i += 1;
  }
  flush({});
  return spans;
}

function sameStyle(a, b) {
  return !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.mono === !!b.mono && !!a.strike === !!b.strike;
}

// Flatten styled spans into space/word atoms (whitespace collapsed to single spaces)
function spansToAtoms(spans) {
  const atoms = [];
  for (const span of spans) {
    for (const part of span.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) atoms.push({ space: true, style: span.style });
      else atoms.push({ space: false, text: part, style: span.style });
    }
  }
  return atoms;
}

// Greedy word-wrap over styled atoms, measuring each atom with its own font
function wrapStyledSpans(spans, maxW, size) {
  const atoms = spansToAtoms(spans);
  const lines = [];
  let cur = [];
  let curW = 0;
  const measure = (text, style) => {
    measureCtx.font = styleFont(style, size);
    return measureCtx.measureText(text).width;
  };
  const pushLine = () => { lines.push(cur); cur = []; curW = 0; };

  for (const atom of atoms) {
    if (atom.space) {
      if (cur.length === 0) continue;
      const w = measure(' ', atom.style);
      if (curW + w <= maxW) { cur.push(atom); curW += w; }
      else pushLine();
      continue;
    }
    const w = measure(atom.text, atom.style);
    if (curW === 0) {
      if (w <= maxW) { cur.push(atom); curW = w; continue; }
      // Break an over-long word/URL by character
      let chunk = '';
      for (const ch of atom.text) {
        if (chunk && measure(chunk + ch, atom.style) > maxW) {
          cur.push({ space: false, text: chunk, style: atom.style });
          pushLine();
          chunk = ch;
        } else chunk += ch;
      }
      if (chunk) { cur.push({ space: false, text: chunk, style: atom.style }); curW = measure(chunk, atom.style); }
    } else if (curW + w <= maxW) {
      cur.push(atom); curW += w;
    } else {
      pushLine();
      cur.push(atom); curW = w;
    }
  }
  if (cur.length) lines.push(cur);
  return lines;
}

// Merge a line's atoms back into styled spans, trimming trailing whitespace
function lineAtomsToSpans(atoms) {
  const spans = [];
  for (const a of atoms) {
    const text = a.space ? ' ' : a.text;
    const last = spans[spans.length - 1];
    if (last && sameStyle(last.style, a.style)) last.text += text;
    else spans.push({ text, style: a.style });
  }
  if (spans.length) spans[spans.length - 1].text = spans[spans.length - 1].text.replace(/\s+$/, '');
  return spans.filter((s) => s.text.length > 0);
}

async function generateQuoteImage(target) {
  const guild = target.guild;
  const member = guild
    ? (target.member || guild.members.cache.get(target.author.id) || await guild.members.fetch(target.author.id).catch(() => null))
    : null;

  // DejaVuSans covers small-caps (ʜ ᴇ ɴ ᴠ ᴄ ʙ ʟ ʀ ʌ) and Latin Extended, so
  // only fall back to the username when the normalized name is empty.
  let displayName = normalizeDisplayText(member?.displayName || target.author?.globalName || target.author?.username || '');
  if (!displayName) displayName = normalizeDisplayText(target.author?.username || '') || 'Unknown';
  const hadBoldItalicMath = hasMathBoldItalicSerif(displayName);

  const roleColor = readableRoleColor(member?.displayHexColor, null) || null;
  const nameFont = (hadBoldItalicMath && HAS_SERIF_BOLD_ITALIC)
    ? `italic bold ${NAME_SIZE}px "QuoteSerifBoldItalic", "${BOLD_FAMILY}", ${SANS_STACK}`
    : `500 ${NAME_SIZE}px "${BOLD_FAMILY}", ${SANS_STACK}`;
  const nameColor = roleColor || (hadBoldItalicMath ? '#E4DFFF' : '#F2F3F5');

  // Discord "Radiant" gradient role colors (primary → secondary → tertiary)
  const nameStyle = getMemberNameStyle(member);
  const toHex = (n) => `#${(n >>> 0).toString(16).padStart(6, '0')}`;

  // Tokenize the display name so Unicode emojis render as Apple images
  const nameTokens = splitLineTokens(displayName);
  const nameEmojiMap = new Map();
  for (const tok of nameTokens) {
    if (tok.type === 'emoji' && !nameEmojiMap.has(tok.value)) {
      nameEmojiMap.set(tok.value, await loadAppleEmoji(tok.value));
    }
  }

  const avatarHash = member?.avatar || target.author?.avatar;
  const isAnimatedAvatar = typeof avatarHash === 'string' && avatarHash.startsWith('a_');
  const avatarUrl = member?.displayAvatarURL({ extension: isAnimatedAvatar ? 'gif' : 'png', size: 128 }) || target.author.displayAvatarURL({ extension: isAnimatedAvatar ? 'gif' : 'png', size: 128 });
  const avatarImg = await loadRemoteImage(avatarUrl);
  const decoUrl = member?.avatarDecorationURL?.({ extension: 'png', size: 256 }) || target.author?.avatarDecorationURL?.({ extension: 'png', size: 256 });
  const decoImg = await loadRemoteImage(decoUrl);
  const roleIconUrl = (typeof member?.roles?.icon === 'function') ? member.roles.icon({ extension: 'png', size: 64 }) : (member?.roles?.icon || null);
  const roleIconImg = await loadRemoteImage(roleIconUrl);

  // Reply context if target is a reply
  let replyInfo = null;
  if (target.reference?.messageId) {
    const parent = await target.fetchReference().catch(() => null);
    if (parent) {
      const pMember = guild ? (parent.member || guild.members.cache.get(parent.author.id) || await guild.members.fetch(parent.author.id).catch(() => null)) : null;
      const pName = normalizeDisplayText(pMember?.displayName || parent.author?.username || 'Unknown');
      const pColor = readableRoleColor(pMember?.displayHexColor, '#DCDDDE');
      const pAvatarUrl = pMember?.displayAvatarURL({ extension: 'png', size: 64 }) || parent.author.displayAvatarURL({ extension: 'png', size: 64 });
      const pAvatarImg = await loadRemoteImage(pAvatarUrl);
      let pText;
      let pIsItalic = false;
      let pHasMedia = false;
      if (parent.content) {
        pText = resolveMentions(parent.content.replace(/\s+/g, ' ').trim(), parent, guild);
      } else if ((parent.attachments?.size > 0) || (parent.embeds?.length > 0)) {
        pText = 'Click to see attachment';
        pIsItalic = true;
        pHasMedia = true;
      } else if (parent.stickers?.size > 0) {
        pText = 'Click to see sticker';
        pIsItalic = true;
      } else {
        pText = 'Click to see message';
      }
      replyInfo = { name: pName, color: pColor, avatarImg: pAvatarImg, text: pText, isItalic: pIsItalic, hasMedia: pHasMedia, member: pMember };
    }
  }

  // Reactions with real reactor avatars (keep Discord's exact reaction order)
  const reactions = [...(target.reactions?.cache?.values?.() || [])]
    .filter((r) => r.emoji && (r.count || 0) > 0)
    .slice(0, 5);

  const reactionItems = [];
  for (const r of reactions) {
    let emojiImg = null;
    let emojiChar = null;
    if (r.emoji.id) {
      const customUrl = r.emoji.imageURL({ extension: 'png', size: 64 });
      emojiImg = await loadRemoteImage(customUrl);
    } else if (r.emoji.name) {
      emojiChar = r.emoji.name;
      emojiImg = await loadAppleEmoji(r.emoji.name);
    }

    const fetchedUsers = await r.users.fetch({ limit: 10 }).catch(() => r.users.cache);
    const reactorAvatars = [];
    for (const u of [...(fetchedUsers?.values?.() || [])].slice(0, 3)) {
      const m = guild ? (guild.members.cache.get(u.id) || await guild.members.fetch(u.id).catch(() => null)) : null;
      const uUrl = m?.displayAvatarURL({ extension: 'png', size: 64 }) || u.displayAvatarURL({ extension: 'png', size: 64 });
      const uImg = await loadRemoteImage(uUrl);
      if (uImg) reactorAvatars.push(uImg);
    }

    reactionItems.push({
      img: emojiImg,
      emoji: emojiChar,
      count: r.count || 0,
      reactorAvatars,
      extraCount: Math.max(0, (r.count || 0) - reactorAvatars.length),
    });
  }

  // Clean mentions in body
  let raw = target.content || '';
  if (guild) {
    raw = resolveMentions(raw, target, guild);
  }

  const ROLE_ICON_SIZE = 22;
  const contentLeft = CARD_X + PAD_X;
  const headerX = contentLeft + AVATAR_SIZE + HEADER_GAP;
  const bodyMaxW = (CARD_X + CARD_W - PAD_X) - headerX;

  measureCtx.font = nameFont;
  let nameWidth = 0;
  for (const tok of nameTokens) {
    if (tok.type === 'text') {
      nameWidth += measureCtx.measureText(tok.value).width;
    } else {
      nameWidth += nameEmojiMap.get(tok.value) ? NAME_SIZE + 2 : measureCtx.measureText(tok.value).width;
    }
  }
  measureCtx.font = TIMESTAMP_FONT;
  const ts = formatTimestamp(new Date(target.createdTimestamp));

  // Parse inline markdown per paragraph, then word-wrap styled spans so bold,
  // italic, code, and strike spans wrap across lines cleanly.
  const paragraphs = raw.split(/\r?\n/);
  const buildLines = (size) => {
    const result = [];
    for (const para of paragraphs) {
      if (para.length === 0) { result.push([]); continue; }
      const wrapped = wrapStyledSpans(parseInline(para), bodyMaxW, size);
      if (wrapped.length === 0) result.push([]);
      else for (const line of wrapped) result.push(lineAtomsToSpans(line));
    }
    return result;
  };

  // Auto-fit font size: 28 → 24 (>5 lines) → 20 (>260 chars)
  let bodySize = BODY_SIZE;
  let bodyLine = BODY_LINE;
  let lines = buildLines(bodySize);
  if (lines.length > 5) {
    bodySize = 24;
    bodyLine = 31;
    lines = buildLines(bodySize);
  }
  if (raw.length > 260) {
    bodySize = 20;
    bodyLine = 27;
    lines = buildLines(bodySize);
  }
  if (lines.length === 0) lines.push([]);

  // Preload Apple emojis inside styled body spans
  const emojiImgMap = new Map();
  for (const spans of lines) {
    for (const span of spans) {
      for (const tok of splitLineTokens(span.text)) {
        if (tok.type === 'emoji' && !emojiImgMap.has(tok.value)) {
          emojiImgMap.set(tok.value, await loadAppleEmoji(tok.value));
        }
      }
    }
  }

  // Measure reaction pills
  const reactionWidths = [];
  for (const item of reactionItems) {
    measureCtx.font = REACTION_COUNT_FONT;
    const cw = measureCtx.measureText(String(item.count)).width;
    let w = 12 + PILL_EMOJI + 8 + cw;
    const avatarsWidth = item.reactorAvatars.length > 0
      ? PILL_AVATAR + (item.reactorAvatars.length - 1) * (PILL_AVATAR - PILL_AVATAR_OVERLAP)
      : 0;
    if (item.reactorAvatars.length > 0) {
      w += 10 + avatarsWidth;
    }
    if (item.extraCount > 0) {
      // Discord-style overlapping count badge (circle overlaps the last avatar)
      w += PILL_AVATAR - PILL_AVATAR_OVERLAP;
    }
    w += 12;
    reactionWidths.push(w);
  }

  // Compute layout with 3-slice vertical expansion for long messages
  const replyOffset = replyInfo ? REPLY_BAR_H : 0;
  const textBottomOffset = 40 + (lines.length * bodyLine);
  const mainHeight = reactionItems.length > 0
    ? Math.max(88, textBottomOffset) + 16 + PILL_HEIGHT
    : Math.max(84, textBottomOffset);
  const totalBlockHeight = replyOffset + mainHeight;

  const lineHeight = bodyLine;
  const bodyHeight = 46 + (lines.length * lineHeight);
  const baseHeight = Math.max(AVATAR_SIZE + 8, bodyHeight);
  const contentBottom = (replyInfo ? REPLY_BAR_H : 0) + baseHeight
    + (reactionItems.length > 0 ? 18 + PILL_HEIGHT : 0);
  const canvasH = Math.min(2200, Math.max(220, 76 + contentBottom + 76));

  // Center around y = 205 only for the standard 440px canvas; anchor to the
  // top of the card when the canvas has expanded.
  const blockTopY = canvasH === 440
    ? Math.max(CARD_Y + 28, Math.round(205 - totalBlockHeight / 2))
    : CARD_Y + 32;
  const avatarX = contentLeft;
  const avatarY = blockTopY + replyOffset;
  const headerY = avatarY + 4;
  const nameBaseline = headerY + NAME_SIZE + 4;
  const bodyY = avatarY + 46;
  const reactionsY = Math.max(bodyY + (lines.length * bodyLine) + 14, avatarY + 90);

  const canvas = createCanvas(CANVAS_W, canvasH);
  const ctx = canvas.getContext('2d');

  const replyMediaImg = replyInfo?.hasMedia ? await loadAppleEmoji('🖼️') : null;

  let bgImg = null;
  try {
    bgImg = await loadImage(TEMPLATE_PATH);
  } catch {
    bgImg = null;
  }

  const drawScene = (phase) => {
    ctx.clearRect(0, 0, CANVAS_W, canvasH);
    if (bgImg) {
      if (canvasH === 440) {
        ctx.drawImage(bgImg, 0, 0, CANVAS_W, CANVAS_H);
      } else {
        // 3-slice vertical stretch keeps rounded corners, shadow, and border sharp
        ctx.drawImage(bgImg, 0, 0, CANVAS_W, 110, 0, 0, CANVAS_W, 110);
        ctx.drawImage(bgImg, 0, 110, CANVAS_W, 220, 0, 110, CANVAS_W, canvasH - 220);
        ctx.drawImage(bgImg, 0, 330, CANVAS_W, 110, 0, canvasH - 110, CANVAS_W, 110);
      }
    } else {
      ctx.fillStyle = '#0F1016';
      ctx.fillRect(0, 0, CANVAS_W, canvasH);
    }

    // Subtle pulsing purple border glow around the card
    const glowAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
    const cardH = canvasH === 440 ? CARD_H : canvasH - 88;
    ctx.save();
    roundRect(ctx, CARD_X, CARD_Y, CARD_W, cardH, 16);
    ctx.shadowColor = `rgba(139, 92, 246, ${glowAlpha})`;
    ctx.shadowBlur = 24;
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(167, 139, 250, ${glowAlpha})`;
    ctx.stroke();
    ctx.restore();

  // Draw reply bar (╭─ [avatar] Name  text)
  if (replyInfo) {
    const replyNameStyle = getMemberNameStyle(replyInfo.member);
    const spineX = avatarX + AVATAR_SIZE / 2;
    const lineY = blockTopY + 12;
    ctx.save();
    ctx.strokeStyle = '#6D6F78';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(spineX, avatarY - 4);
    ctx.lineTo(spineX, lineY + 6);
    ctx.quadraticCurveTo(spineX, lineY, spineX + 8, lineY);
    ctx.lineTo(headerX - 8, lineY);
    ctx.stroke();
    ctx.restore();

    let rx = headerX;
    if (replyInfo.avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rx + REPLY_AVATAR / 2, lineY, REPLY_AVATAR / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(replyInfo.avatarImg, rx, lineY - REPLY_AVATAR / 2, REPLY_AVATAR, REPLY_AVATAR);
      ctx.restore();
      rx += REPLY_AVATAR + 7;
    }

    ctx.font = `bold 16px "${BOLD_FAMILY}", ${SANS_STACK}`;
    const replyNameWidth = ctx.measureText(replyInfo.name).width;
    ctx.fillStyle = makeNameFillStyle(ctx, replyNameStyle, rx, replyNameWidth, replyInfo.color);
    ctx.fillText(replyInfo.name, rx, lineY + 6);
    rx += replyNameWidth + 8;

    ctx.font = replyInfo.isItalic ? `italic 16px ${SANS_STACK}` : `16px ${SANS_STACK}`;
    ctx.fillStyle = '#B5BAC1';
    const maxReplyTextW = (CARD_X + CARD_W - PAD_X) - rx;
    let rText = replyInfo.text;
    while (rText.length > 3 && ctx.measureText(rText).width > maxReplyTextW) {
      rText = rText.slice(0, -4) + '...';
    }
    ctx.fillText(rText, rx, lineY + 6);
    rx += ctx.measureText(rText).width + 4;

    if (replyInfo.hasMedia && replyMediaImg) {
      ctx.drawImage(replyMediaImg, rx, lineY + 6 - 16, 16, 16);
    }
  }

  // Avatar + wreath decoration (animated avatars/decorations pulse cleanly)
  const avPulse = isAnimatedAvatar ? 1 + 0.04 * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2)) : 1;
  if (avatarImg) {
    const size = AVATAR_SIZE * avPulse;
    const offset = (AVATAR_SIZE - size) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarX + AVATAR_SIZE / 2, avatarY + AVATAR_SIZE / 2, AVATAR_SIZE / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(avatarImg, avatarX + offset, avatarY + offset, size, size);
    ctx.restore();
  }
  if (decoImg) {
    ctx.save();
    ctx.globalAlpha = 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
    ctx.drawImage(decoImg, avatarX + (AVATAR_SIZE - DECO_SIZE) / 2, avatarY + (AVATAR_SIZE - DECO_SIZE) / 2, DECO_SIZE, DECO_SIZE);
    ctx.restore();
  }

  // Header (razor-sharp: no shadow/glow on the name)
  ctx.textAlign = 'left';
  ctx.font = nameFont;
  ctx.fillStyle = makeNameFillStyle(ctx, nameStyle, headerX, nameWidth, nameColor);
  let nameX = headerX;
  for (const tok of nameTokens) {
    if (tok.type === 'text') {
      ctx.fillText(tok.value, nameX, nameBaseline);
      nameX += ctx.measureText(tok.value).width;
    } else {
      const nImg = nameEmojiMap.get(tok.value);
      if (nImg) {
        ctx.drawImage(nImg, nameX + 1, nameBaseline - NAME_SIZE + 3, NAME_SIZE, NAME_SIZE);
        nameX += NAME_SIZE + 2;
      } else {
        ctx.fillText(tok.value, nameX, nameBaseline);
        nameX += ctx.measureText(tok.value).width;
      }
    }
  }

  let cursor = headerX + nameWidth + 12;
  if (roleIconImg) {
    ctx.drawImage(roleIconImg, cursor, nameBaseline - ROLE_ICON_SIZE + 6, ROLE_ICON_SIZE, ROLE_ICON_SIZE);
    cursor += ROLE_ICON_SIZE + 8;
  }
  ctx.font = TIMESTAMP_FONT;
  ctx.fillStyle = '#949BA4';
  ctx.fillText(ts, cursor, nameBaseline);

  // Body with inline markdown styling + Apple iOS emoji rendering
  ctx.fillStyle = '#F2F3F5';
  let by = bodyY + bodySize;
  for (const spans of lines) {
    let bx = headerX;
    for (const span of spans) {
      const style = span.style;
      ctx.font = styleFont(style, bodySize);
      const tokens = splitLineTokens(span.text);

      // Measure the span (text + emoji widths) for the code pill / strike
      let spanWidth = 0;
      for (const tok of tokens) {
        if (tok.type === 'emoji' && emojiImgMap.get(tok.value)) spanWidth += bodySize + 2;
        else spanWidth += ctx.measureText(tok.value).width;
      }

      const spanStartX = bx;
      if (style.mono) {
        roundRect(ctx, bx, by - bodySize - 1, spanWidth + 10, bodySize + 8, 4);
        ctx.fillStyle = '#111214';
        ctx.fill();
        bx += 5;
      }

      ctx.fillStyle = '#F2F3F5';
      for (const tok of tokens) {
        if (tok.type === 'text') {
          ctx.fillText(tok.value, bx, by);
          bx += ctx.measureText(tok.value).width;
        } else {
          const eImg = emojiImgMap.get(tok.value);
          if (eImg) {
            ctx.drawImage(eImg, bx + 1, by - bodySize + 3, bodySize, bodySize);
            bx += bodySize + 2;
          } else {
            ctx.fillText(tok.value, bx, by);
            bx += ctx.measureText(tok.value).width;
          }
        }
      }

      if (style.mono) bx += 5;

      if (style.strike) {
        ctx.save();
        ctx.strokeStyle = '#F2F3F5';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(spanStartX, by - bodySize / 2);
        ctx.lineTo(bx, by - bodySize / 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    by += bodyLine;
  }

  // Discord-style unified reaction pills with iOS emojis + overlapping reactor avatars
  if (reactionItems.length) {
    let rx = headerX;
    for (let i = 0; i < reactionItems.length; i++) {
      const item = reactionItems[i];
      const pw = reactionWidths[i];
      if (rx + pw > CARD_X + CARD_W - PAD_X) break;

      roundRect(ctx, rx, reactionsY, pw, PILL_HEIGHT, 14);
      ctx.fillStyle = 'rgba(88, 101, 242, 0.22)';
      ctx.fill();
      ctx.strokeStyle = '#5865F2';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      let px = rx + 12;
      if (item.img) {
        ctx.drawImage(item.img, px, reactionsY + (PILL_HEIGHT - PILL_EMOJI) / 2, PILL_EMOJI, PILL_EMOJI);
      } else if (item.emoji) {
        ctx.font = `${PILL_EMOJI}px ${SANS_STACK}`;
        ctx.fillStyle = '#F2F3F5';
        ctx.fillText(item.emoji, px, reactionsY + PILL_HEIGHT / 2 + PILL_EMOJI / 2 - 4);
      }
      px += PILL_EMOJI + 8;

      ctx.font = REACTION_COUNT_FONT;
      ctx.fillStyle = '#DEE0FC';
      ctx.fillText(String(item.count), px, reactionsY + PILL_HEIGHT / 2 + 8);
      px += ctx.measureText(String(item.count)).width + 10;

      for (let a = 0; a < item.reactorAvatars.length; a++) {
        const av = item.reactorAvatars[a];
        const ax = px + a * (PILL_AVATAR - PILL_AVATAR_OVERLAP);
        const ay = reactionsY + (PILL_HEIGHT - PILL_AVATAR) / 2;

        ctx.save();
        ctx.beginPath();
        ctx.arc(ax + PILL_AVATAR / 2, ay + PILL_AVATAR / 2, PILL_AVATAR / 2 + 1.5, 0, Math.PI * 2);
        ctx.fillStyle = '#1E1F26';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ax + PILL_AVATAR / 2, ay + PILL_AVATAR / 2, PILL_AVATAR / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(av, ax, ay, PILL_AVATAR, PILL_AVATAR);
        ctx.restore();
      }

      if (item.extraCount > 0) {
        // Discord-style dark circle badge overlapping the last avatar
        const bx = px + item.reactorAvatars.length * (PILL_AVATAR - PILL_AVATAR_OVERLAP);
        const by = reactionsY + (PILL_HEIGHT - PILL_AVATAR) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx + PILL_AVATAR / 2, by + PILL_AVATAR / 2, PILL_AVATAR / 2, 0, Math.PI * 2);
        ctx.fillStyle = '#111214';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#1E1F26';
        ctx.stroke();
        ctx.font = `bold 15px "${BOLD_FAMILY}", ${SANS_STACK}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${item.extraCount}`, bx + PILL_AVATAR / 2, by + PILL_AVATAR / 2 + 0.5);
        ctx.restore();
      }

      rx += pw + REACTION_GAP;
    }
  }
  };

  // Render a single frame, then convert to a high-quality GIF via sharp
  drawScene(0);
  const pngBuffer = canvas.toBuffer('image/png');
  const gifBuffer = await sharp(pngBuffer)
    .gif({ effort: 4, dither: 0.5 })
    .toBuffer();

  return gifBuffer;
}

module.exports = {
  name: 'quote',
  aliases: ['q'],
  description: 'Render a quoted message as an image',
  usage: 'quote [message ID/link] or reply to a message',
  generateQuoteImage,
  async execute(message, args) {
    const now = Date.now();
    const last = cooldowns.get(message.author.id);
    if (last && now - last < COOLDOWN_MS) {
      const wait = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
      return sendError(message, 'Slow Down', `Wait ${wait}s before using \`'quote\` again.`).catch(() => { });
    }
    cooldowns.set(message.author.id, now);

    if (args[0] && (args[0] === 'quote' || args[0] === 'q')) args.shift();
    let target = await (async () => {
      if (message.reference?.messageId) {
        const ref = await message.fetchReference().catch(() => null);
        if (ref) return ref;
      }
      if (args.length) {
        for (const arg of args) {
          if (/^\d{17,20}$/.test(arg)) {
            const f = await message.channel.messages.fetch(arg).catch(() => null);
            if (f) return f;
          }
        }
      }
      try {
        const msgs = await message.channel.messages.fetch({ limit: 10, before: message.id });
        return msgs.find((m) => !m.author.bot && (m.content || m.embeds.length || m.stickers.length)) || null;
      } catch {
        return null;
      }
    })();

    if (!target || (!target.content && !target.embeds.length && !target.stickers.length)) {
      return sendError(message, 'Nothing to Quote', 'Reply to a message or provide a message link/ID.').catch(() => { });
    }

    target = await target.fetch(true).catch(() => target);

    try {
      const buffer = await generateQuoteImage(target);
      await message.reply({ files: [new AttachmentBuilder(buffer, { name: 'quote.gif' })], allowedMentions: { repliedUser: false } }).catch(() => { });
    } catch (error) {
      console.error('quote generation error:', error);
      return sendError(message, 'Quote Failed', 'Unable to render the quote image.').catch(() => { });
    }
  },
};