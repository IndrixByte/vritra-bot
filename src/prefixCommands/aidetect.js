const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const FormData = require('form-data');
const sharp = require('sharp');

const FONT_DIR = path.join(__dirname, '../assets/fonts');
const REGULAR_FONT = path.join(FONT_DIR, 'DejaVuSans.ttf');
const BOLD_FONT = path.join(FONT_DIR, 'DejaVuSans-Bold.ttf');
if (fs.existsSync(REGULAR_FONT)) GlobalFonts.registerFromPath(REGULAR_FONT, 'QuoteFont');
if (fs.existsSync(BOLD_FONT)) GlobalFonts.registerFromPath(BOLD_FONT, 'QuoteFontBold');
const FONT = GlobalFonts.families.some(f => f.family === 'QuoteFont') ? 'QuoteFont' : 'sans-serif';
const BOLD = GlobalFonts.families.some(f => f.family === 'QuoteFontBold') ? 'QuoteFontBold' : FONT;

const COMMAND_NAMES = new Set(['aidetect', 'aicheck']);

async function resolveImageUrl(message, args) {
  const att = message.attachments?.first?.();
  if (att && (att.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(att.url))) return att.url;
  try {
    const ref = await message.fetchReference();
    if (ref) {
      const a = ref.attachments?.first?.();
      if (a && (a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.url))) return a.url;
      for (const e of ref.embeds || []) {
        if (e.image?.url) return e.image.url;
        if (e.thumbnail?.url) return e.thumbnail.url;
      }
      if (ref.stickers?.size) { const s = ref.stickers.first(); if (s?.url && !/\.json$/i.test(s.url)) return s.url; }
    }
  } catch {}
  for (const a of args) if (/^https?:\/\//i.test(a)) return a;
  if (args.length) {
    const input = args.join(' ').trim();
    const member = await resolveMember(message.guild, input).catch(() => null);
    const user = member?.user || (await resolveUser(message.client, message.guild, input).catch(() => null));
    if (user) return user.displayAvatarURL({ extension: 'png', size: 512 });
  }
  try {
    const msgs = await message.channel.messages.fetch({ limit: 10 });
    for (const m of msgs.values()) {
      const a = m.attachments?.first?.();
      if (a && (a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.url))) return a.url;
      for (const e of m.embeds || []) {
        if (e.image?.url) return e.image.url;
        if (e.thumbnail?.url) return e.thumbnail.url;
      }
    }
  } catch {}
  return null;
}

async function detectSightengine(buffer) {
  const form = new FormData();
  form.append('media', buffer, { filename: 'image.png', contentType: 'image/png' });
  form.append('models', 'genai');
  form.append('api_user', process.env.SIGHTENGINE_USER);
  form.append('api_secret', process.env.SIGHTENGINE_SECRET);
  const res = await axios.post('https://api.sightengine.com/1.0/check.json', form, { headers: form.getHeaders(), timeout: 30000 });
  const score = res.data?.type?.ai_generated;
  return typeof score === 'number' ? score : null;
}

async function detectHF(buffer) {
  const res = await axios.post('https://router.huggingface.co/hf-inference/models/umm-maybe/AI-image-detector', buffer, {
    headers: { Authorization: `Bearer ${process.env.HF_TOKEN}`, 'Content-Type': 'image/png' },
    timeout: 30000
  });
  const arr = Array.isArray(res.data) ? res.data : [];
  const hit = arr.find(x => /artificial|ai/i.test(x.label || ''));
  return hit ? Number(hit.score) : (arr[0]?.score ?? null);
}

async function renderCard(imageBuffer, aiScore, imageUrl = null) {
  const CANVAS_W = 820, PAD = 28, INNER_W = 764;
  const maxW = 764, maxH = 280;
  console.log('[AIDETECT] Loading image from URL:', imageUrl || 'buffer');
  let img = null;
  try {
    if (imageUrl && !/\.(svg)$/i.test(imageUrl)) {
      const response = await axios.get(imageUrl, { responseType: 'arraybuffer' }).catch(() => null);
      if (response) {
        const contentType = response.headers['content-type'] || '';
        if (contentType.includes('image/svg+xml')) {
          console.log('[AIDETECT] SVG detected, using fallback');
          img = null;
        } else {
          const imageBuffer2 = Buffer.from(response.data, 'binary');
          img = await loadImage(imageBuffer2);
        }
      } else {
        img = await loadImage(imageBuffer);
      }
    } else {
      img = await loadImage(imageBuffer);
    }
  } catch (e) {
    console.error('aidetect image load error:', e?.message || e);
    try { img = await loadImage(imageBuffer); } catch (_) { img = null; }
  }
  console.log('[AIDETECT] Image loaded successfully:', !!img);

  let imgDrawW = maxW, imgDrawH = 200;
  if (img) {
    const aspect = img.width / img.height;
    imgDrawW = maxW; imgDrawH = Math.round(maxW / aspect);
    if (imgDrawH > maxH) { imgDrawH = maxH; imgDrawW = Math.round(maxH * aspect); }
  } else {
    imgDrawH = 0;
  }
  const canvasW = 820;
  const canvasH = 28 + imgDrawH + (imgDrawH > 0 ? 20 : 0) + 78 + 16 + 206 + 38;
  const canvas = createCanvas(canvasW, canvasH);
  const ctx = canvas.getContext('2d');
  // bg
  ctx.fillStyle = '#13141A';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const imgX = Math.round((820 - imgDrawW) / 2);
  const imgY = 28;
  // clip rounded 14
  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(imgX, imgY, imgDrawW, imgDrawH, 14);
    ctx.clip();
    ctx.drawImage(img, imgX, imgY, imgDrawW, imgDrawH);
    ctx.restore();
  }

  const realPct = Math.round((1 - aiScore) * 100);
  let fill, border, pill, verdict;
  if (realPct >= 70) { fill = 'rgba(87,242,135,0.12)'; border = '#57F287'; pill = '#57F287'; verdict = 'This image appears to be authentic'; }
  else if (realPct >= 35) { fill = 'rgba(250,166,26,0.14)'; border = '#FAA61A'; pill = '#FAA61A'; verdict = 'This image may be edited or AI'; }
  else { fill = 'rgba(237,66,69,0.14)'; border = '#ED4245'; pill = '#ED4245'; verdict = 'This image is likely AI-generated'; }

  const by = imgDrawH > 0 ? 28 + imgDrawH + 20 : 28;
  const bx = PAD, bw = 764, bh = 78;
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = 1.5; ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `bold 22px ${BOLD}`;
  ctx.fillText(verdict, bx + 20, by + 46);

  const pillText = `${realPct}% REAL`;
  ctx.font = `bold 20px ${BOLD}`;
  const pw = ctx.measureText(pillText).width + 24;
  const ph = 36;
  const px = bx + bw - pw - 16, py = by + (bh - ph) / 2;
  ctx.fillStyle = pill;
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 18); ctx.fill();
  ctx.fillStyle = '#0B0C10';
  ctx.textAlign = 'center';
  ctx.fillText(pillText, px + pw / 2, py + 24);
  ctx.textAlign = 'left';

  const sy = by + bh + 16, sx = PAD, sw = 764, sh = 206;
  ctx.fillStyle = '#1A1B23';
  ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.stroke();

  const aiPct = 100 - realPct;
  const confidence = (aiScore >= 0.8 || aiScore <= 0.2) ? 'High' : (aiScore >= 0.65 || aiScore <= 0.35) ? 'Medium' : 'Low';
  const classification = realPct >= 70 ? 'Authentic' : realPct >= 35 ? 'Uncertain' : 'AI-Generated';

  const rows = [
    { label: 'AI Likelihood', value: `${aiPct}%`, color: border },
    { label: 'Confidence', value: confidence, color: '#FFFFFF' },
    { label: 'Classification', value: classification, color: '#FFFFFF' },
  ];
  let ry = sy + 34;
  for (let i = 0; i < rows.length; i++) {
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = '#949BA4';
    ctx.fillText(rows[i].label, sx + 24, ry);
    ctx.font = `bold 18px ${BOLD}`;
    ctx.fillStyle = rows[i].color;
    ctx.textAlign = 'right';
    ctx.fillText(rows[i].value, sx + sw - 24, ry);
    ctx.textAlign = 'left';
    ry += 52;
    if (i < rows.length - 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx + 24, ry - 26); ctx.lineTo(sx + sw - 24, ry - 26); ctx.stroke();
    }
  }
  const barY = sy + sh - 36;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath(); ctx.roundRect(sx + 24, barY, sw - 48, 8, 4); ctx.fill();
  ctx.fillStyle = border;
  ctx.beginPath(); ctx.roundRect(sx + 24, barY, (sw - 48) * (aiPct / 100), 8, 4); ctx.fill();

  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = '#6D6F78';
  ctx.textAlign = 'right';
  ctx.fillText('Vritra • Image Forensics', canvasW - 28, canvasH - 14);
  ctx.textAlign = 'left';

  return canvas.toBuffer('image/png');
}

async function renderFallbackEmbed(message, aiScore) {
  const { EmbedBuilder } = require('discord.js');
  const realPct = Math.round((1 - aiScore) * 100);
  const aiPct = 100 - realPct;
  const confidence = (aiScore >= 0.8 || aiScore <= 0.2) ? 'High' : (aiScore >= 0.65 || aiScore <= 0.35) ? 'Medium' : 'Low';
  const classification = realPct >= 70 ? 'Authentic' : realPct >= 35 ? 'Uncertain' : 'AI-Generated';
  let color = '#57F287';
  if (realPct < 70 && realPct >= 35) color = '#FAA61A';
  else if (realPct < 35) color = '#ED4245';

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle('🔍 AI Image Detection Result')
    .setDescription(classification === 'Authentic' 
      ? 'This image appears to be authentic' 
      : classification === 'Uncertain' 
        ? 'This image may be edited or AI-generated' 
        : 'This image is likely AI-generated')
    .addFields(
      { name: 'AI Likelihood', value: `${aiPct}%`, inline: true },
      { name: 'Confidence', value: confidence, inline: true },
      { name: 'Classification', value: classification, inline: true }
    )
    .setFooter({ text: 'Vritra • Image Forensics' })
    .setTimestamp();

  return message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } });
}

module.exports = {
  name: 'aidetect',
  aliases: ['aicheck'],
  description: 'Detect whether an image is AI-generated',
  usage: "isai [image url | @user]",
  async execute(message, args, client) {
    let a = [...args];
    if (a.length && COMMAND_NAMES.has(a[0].toLowerCase())) a.shift();

    const hasSE = !!process.env.SIGHTENGINE_USER && !!process.env.SIGHTENGINE_SECRET;
    const hasHF = !!process.env.HF_TOKEN;
    if (!hasSE && !hasHF) {
      return sendError(message, 'Not Configured', 'Add `SIGHTENGINE_USER` + `SIGHTENGINE_SECRET` (or `HF_TOKEN`) to `.env`.');
    }

    const mediaUrl = await resolveImageUrl(message, a);
    if (!mediaUrl) return sendError(message, 'No Image Found', 'Reply to an image, attach one, paste a URL, or pass a user.');

    const pill = await message.reply('⌕ Analyzing image...').catch(() => null);

    let frameBuffer;
    try {
      const res = await axios.get(mediaUrl, { responseType: 'arraybuffer', timeout: 10000 });
      const isGif = /gif/i.test(mediaUrl) || (res.headers['content-type'] || '').includes('image/gif');
      if (isGif) {
        const meta = await sharp(Buffer.from(res.data), { animated: true }).metadata();
        const midPage = meta.pages && meta.pages > 1 ? Math.floor(meta.pages / 2) : 0;
        frameBuffer = await sharp(Buffer.from(res.data), { page: midPage }).png().toBuffer();
      } else {
        frameBuffer = Buffer.from(res.data);
      }
    } catch (e) {
      console.error('aidetect download error:', e?.message || e);
      if (pill) await pill.delete().catch(() => {});
      return sendError(message, 'Download Failed', 'Could not fetch the image.');
    }

    let score = null;
    try {
      if (hasSE) score = await detectSightengine(frameBuffer);
      if (score === null && hasHF) score = await detectHF(frameBuffer);
    } catch (e) { console.error('aidetect detect error:', e?.message || e); }

    if (score === null) {
      if (pill) await pill.delete().catch(() => {});
      return sendError(message, 'Detection Failed', 'Could not analyze the image. Try again later.');
    }

    try {
      const buf = await renderCard(frameBuffer, score, mediaUrl);
      const att = new AttachmentBuilder(buf, { name: 'aidetect.png' });
      if (pill) await pill.edit({ content: '', files: [att], allowedMentions: { repliedUser: false } }).catch(() => {});
      else await message.reply({ files: [att], allowedMentions: { repliedUser: false } }).catch(() => {});
    } catch (e) {
      console.error('aidetect canvas error:', e?.message || e);
      if (pill) await pill.delete().catch(() => {});
      return renderFallbackEmbed(message, score);
    }
  }
};
