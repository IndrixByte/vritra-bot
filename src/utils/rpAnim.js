const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');
const axios = require('axios');
const { getUserGender } = require('./gender.js');
const { AttachmentBuilder } = require('discord.js');
const fs = require('fs');
const path = require('path');

const MARRIAGES_FILE = path.join(process.cwd(), 'data', 'marriages.json');

function loadMarriages() {
  try { return JSON.parse(fs.readFileSync(MARRIAGES_FILE, 'utf8')); } catch { return {}; }
}
function saveMarriages(data) {
  fs.mkdirSync(path.dirname(MARRIAGES_FILE), { recursive: true });
  fs.writeFileSync(MARRIAGES_FILE, JSON.stringify(data, null, 2));
}

async function fetchAvatar(user, size = 512) {
  const url = user.displayAvatarURL({ extension: 'png', size });
  const response = await axios.get(url, { responseType: 'arraybuffer', timeout: 5000 });
  return loadImage(Buffer.from(response.data));
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function encodeGif(frames, width, height, frameCount, delay) {
  const buf = await sharp(Buffer.concat(frames), {
    raw: { width, height: height * frameCount, channels: 4, pageHeight: height },
  }).gif({ delay: Array(frameCount).fill(delay), loop: 0 }).toBuffer();
  return buf;
}

// KILL: GTA WASTED
async function renderKill(authorImg, targetImg, authorName, targetName) {
  const W = 440, H = 248, FRAMES = 18, DELAY = 55;
  const frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const p = f / (FRAMES - 1);
    // background avatar full-bleed zoom
    const zoom = 1 + p * 0.15;
    const sw = targetImg.width, sh = targetImg.height;
    const dw = W * zoom, dh = H * zoom;
    const dx = (W - dw) / 2, dy = (H - dh) / 2;
    ctx.drawImage(targetImg, dx, dy, dw, dh);
    // desaturate progress
    // redraw with grayscale filter by overlay? Use filter on canvas via globalComposite? Simpler: apply filter to image draw already done; re-draw desat by saving pixels? Use ctx.filter before draw.
    // redo properly:
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.filter = `grayscale(${Math.min(1, p * 1.5)}) brightness(${1 - p * 0.4})`;
    ctx.drawImage(targetImg, dx, dy, dw, dh);
    ctx.restore();
    // red impact flash frames 1-3
    if (f < 3) {
      ctx.fillStyle = `rgba(220,38,38,${0.5 - f * 0.15})`;
      ctx.fillRect(0, 0, W, H);
    }
    // dark horizontal bar
    const barAlpha = Math.min(0.75, Math.max(0, (p - 0.3) * 1.5));
    ctx.fillStyle = `rgba(0,0,0,${barAlpha})`;
    ctx.fillRect(0, H / 2 - 40, W, 80);
    // WASTED text
    const textAlpha = Math.min(1, Math.max(0, (p - 0.4) * 2));
    ctx.globalAlpha = textAlpha;
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#000';
    ctx.strokeText('WASTED', W / 2, H / 2 - 4);
    ctx.fillStyle = '#E11D48';
    ctx.fillText('WASTED', W / 2, H / 2 - 4);
    ctx.globalAlpha = 1;
    // subtext
    if (p > 0.55) {
      ctx.globalAlpha = Math.min(1, (p - 0.55) * 3);
      ctx.font = '14px sans-serif';
      ctx.fillStyle = '#9A9BA0';
      ctx.fillText(`${authorName} eliminated ${targetName}`, W / 2, H / 2 + 34);
      ctx.globalAlpha = 1;
    }
    frames.push(Buffer.from(ctx.getImageData(0, 0, W, H).data));
  }
  const gif = await encodeGif(frames, W, H, FRAMES, DELAY);
  return new AttachmentBuilder(gif, { name: 'kill.gif' });
}

// SLAP: comic panel
async function renderSlap(authorImg, targetImg, authorName, targetName) {
  const W = 440, H = 250, FRAMES = 14, DELAY = 55;
  const frames = [];
  for (let f = 0; f < FRAMES; f++) {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const p = f / (FRAMES - 1);
    // frame bg
    ctx.fillStyle = '#1E1F22';
    ctx.fillRect(0, 0, W, H);
    // halftone dots
    for (let i = 0; i < 60; i++) {
      const x = (i * 37) % W, y = (i * 53) % H;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    // speed lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 40 + i * 18);
      ctx.lineTo(W, 40 + i * 18);
      ctx.stroke();
    }
    // positions
    let ax = 90, ay = H / 2;
    let tx = W - 90, ty = H / 2;
    let tAngle = 0;
    let shakeX = 0, shakeY = 0;
    if (p < 0.35) {
      ax = 90 + p / 0.35 * 120;
    } else if (p < 0.5) {
      ax = 210;
    } else {
      ax = 210;
      const impact = (p - 0.5) / 0.15;
      tAngle = -impact * 0.49; // ~-28deg
      tx = W - 90 + impact * 30;
      // screen shake frames 3 around impact
      if (f >= 7 && f <= 9) { shakeX = (Math.random() - 0.5) * 8; shakeY = (Math.random() - 0.5) * 8; }
    }
    ctx.save();
    ctx.translate(shakeX, shakeY);
    // author avatar circular
    const ar = 50;
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(authorImg, ax - ar, ay - ar, ar * 2, ar * 2);
    ctx.restore();
    // speech bubble SILENCE
    if (p > 0.2) {
      ctx.fillStyle = '#fff';
      drawRoundedRect(ctx, ax - 40, ay - 90, 80, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SILENCE', ax, ay - 76);
    }
    // motion arc
    if (p > 0.2 && p < 0.5) {
      ctx.strokeStyle = 'rgba(250,204,21,0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ax, ay, 70, -0.6, 0.6);
      ctx.stroke();
    }
    // target avatar
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(tAngle);
    const tr = 50;
    ctx.beginPath(); ctx.arc(0, 0, tr, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(targetImg, -tr, -tr, tr * 2, tr * 2);
    ctx.restore();
    // SMACK burst on impact
    if (f >= 7 && f <= 9) {
      ctx.fillStyle = '#EF4444';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('*SMACK!*', tx, ty - 70);
    }
    ctx.restore();
    frames.push(Buffer.from(ctx.getImageData(0, 0, W, H).data));
  }
  const gif = await encodeGif(frames, W, H, FRAMES, DELAY);
  return new AttachmentBuilder(gif, { name: 'slap.gif' });
}

// KISS/HUG polaroid
async function renderPolaroid(action, authorImg, targetImg, authorName, targetName) {
  const W = 420, H = 220, FRAMES = 16, DELAY = 60;
  const frames = [];
  const caption = action === 'kiss' ? 'caught in 4k' : 'certified duo';
  for (let f = 0; f < FRAMES; f++) {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const p = f / (FRAMES - 1);
    ctx.fillStyle = '#1E1F22';
    ctx.fillRect(0, 0, W, H);
    // polaroid frame
    ctx.fillStyle = '#2B2D31';
    drawRoundedRect(ctx, 20, 20, W - 40, H - 40, 10);
    ctx.fill();
    // avatars inside
    const ax = W / 2 - 60, ay = H / 2 - 10;
    const tx = W / 2 + 60, ty = H / 2 - 10;
    const r = 45;
    ctx.save(); ctx.beginPath(); ctx.arc(ax, ay, r, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(authorImg, ax - r, ay - r, r * 2, r * 2); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(targetImg, tx - r, ty - r, r * 2, r * 2); ctx.restore();
    // heart/sparkle overlay
    const flash = Math.sin(p * Math.PI * 4);
    ctx.globalAlpha = 0.3 + 0.3 * flash;
    ctx.fillStyle = action === 'kiss' ? '#F472B6' : '#9B87F5';
    ctx.beginPath(); ctx.arc(W / 2, H / 2 - 10, 12 + flash * 4, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // camera flash
    if (f === 0 || f === 8) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(0, 0, W, H);
    }
    // caption
    ctx.fillStyle = '#E4E4E4';
    ctx.font = 'italic 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(caption, W / 2, H - 30);
    frames.push(Buffer.from(ctx.getImageData(0, 0, W, H).data));
  }
  const gif = await encodeGif(frames, W, H, FRAMES, DELAY);
  return new AttachmentBuilder(gif, { name: `${action}.gif` });
}

async function playGifAnimation(message, action, author, target) {
  const authorMember = message.guild?.members.cache.get(author.id);
  const targetMember = message.guild?.members.cache.get(target.id);
  const authorGender = getUserGender(authorMember);
  const targetGender = getUserGender(targetMember);

  const [authorImg, targetImg] = await Promise.all([fetchAvatar(author), fetchAvatar(target)]);

  const authorName = author.globalName || author.username;
  const targetName = target.globalName || target.username;

  if (action === 'kill') {
    const att = await renderKill(authorImg, targetImg, authorName, targetName);
    return message.reply({ files: [att], allowedMentions: { parse: [], repliedUser: false } });
  }
  if (action === 'slap') {
    const att = await renderSlap(authorImg, targetImg, authorName, targetName);
    return message.reply({ files: [att], allowedMentions: { parse: [], repliedUser: false } });
  }
  if (action === 'kiss' || action === 'hug') {
    const att = await renderPolaroid(action, authorImg, targetImg, authorName, targetName);
    return message.reply({ files: [att], allowedMentions: { parse: [], repliedUser: false } });
  }

  // marry: certificate PNG
  if (action === 'marry') {
    const marriages = loadMarriages();
    if (marriages[author.id] || marriages[target.id]) {
      return message.reply({ content: 'One of you is already married.', allowedMentions: { parse: [] } });
    }
    // proposal handled in marry.js ideally; here just certificate
    marriages[author.id] = { partnerId: target.id, date: new Date().toISOString() };
    marriages[target.id] = { partnerId: author.id, date: new Date().toISOString() };
    saveMarriages(marriages);

    // certificate 680x360
    const W = 680, H = 360;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1E1F22';
    ctx.fillRect(0, 0, W, H);
    // gold border
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 10, 10, W - 20, H - 20, 16);
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Certificate of Marriage', W / 2, 60);
    // avatars
    const ar = 60;
    const ax = W / 2 - 120, ay = 180;
    const tx = W / 2 + 120, ty = 180;
    ctx.save(); ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(authorImg, ax - ar, ay - ar, ar * 2, ar * 2); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(tx, ty, ar, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(targetImg, tx - ar, ty - ar, ar * 2, ar * 2); ctx.restore();
    // role pills
    const ag = authorGender === 'female' ? 'Female' : authorGender === 'male' ? 'Male' : 'Neutral';
    const tg = targetGender === 'female' ? 'Female' : targetGender === 'male' ? 'Male' : 'Neutral';
    function pill(x, y, label, color) {
      ctx.fillStyle = color;
      const tw = ctx.measureText(label).width + 20;
      drawRoundedRect(ctx, x - tw / 2, y, tw, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#1E1F22';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y + 16);
    }
    ctx.font = 'bold 12px sans-serif';
    pill(ax, ay + 75, ag, '#FACC15');
    pill(tx, ty + 75, tg, '#FACC15');
    // names
    ctx.fillStyle = '#E4E4E4';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(authorName, ax, ay + 120);
    ctx.fillText(targetName, tx, ty + 120);
    // date
    ctx.fillStyle = '#9A9BA0';
    ctx.font = '14px sans-serif';
    ctx.fillText(new Date().toLocaleDateString(), W / 2, H - 40);
    const buf = canvas.toBuffer('image/png');
    const att = new AttachmentBuilder(buf, { name: 'marriage.png' });
    return message.reply({ files: [att], allowedMentions: { parse: [], repliedUser: false } });
  }
}

module.exports = { playGifAnimation, loadMarriages, saveMarriages };
module.exports.playGifAnimation = playGifAnimation;
