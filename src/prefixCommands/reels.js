const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const axios = require('axios');
const sharp = require('sharp');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { sendError } = require('../utils/ui.js');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');

const execFileAsync = promisify(execFile);
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const COMPRESS_THRESHOLD_BYTES = 24 * 1024 * 1024;
const TEMP_DIR = path.join(__dirname, '../../temp_downloads');
const COOLDOWN_MS = 15 * 1000;
const COLLECTOR_TIME = 3 * 60 * 1000;
const INVALID_USERNAME_RE = /[^a-zA-Z0-9._]/;

const userCooldowns = new Map();
const sessionCache = new Map();

function ensureTempDir() { if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true }); }
function formatNum(n) {
  if (n === undefined || n === null) return '0';
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  if (v >= 1e9) return (v/1e9).toFixed(1).replace(/\.0$/,'') + 'B';
  if (v >= 1e6) return (v/1e6).toFixed(1).replace(/\.0$/,'') + 'M';
  if (v >= 1e3) return (v/1e3).toFixed(1).replace(/\.0$/,'') + 'K';
  return v.toLocaleString();
}

async function fetchRapidApi(username) {
  if (!process.env.RAPIDAPI_KEY) return null;
  const headers = { 'x-rapidapi-key': process.env.RAPIDAPI_KEY, 'x-rapidapi-host': 'tiktok-scraper7.p.rapidapi.com' };
  try {
    const [infoRes, postsRes] = await Promise.all([
      axios.get('https://tiktok-scraper7.p.rapidapi.com/user/info', { params: { unique_id: username }, headers, timeout: 15000 }),
      axios.get('https://tiktok-scraper7.p.rapidapi.com/user/posts', { params: { unique_id: username, count: 30 }, headers, timeout: 15000 }),
    ]);
    const user = infoRes.data?.data?.user || infoRes.data?.user;
    const stats = infoRes.data?.data?.stats || infoRes.data?.stats || {};
    const videos = postsRes.data?.data?.videos || postsRes.data?.videos || [];
    const cursor = postsRes.data?.data?.cursor || postsRes.data?.cursor;
    const hasMore = postsRes.data?.data?.hasMore ?? postsRes.data?.hasMore;
    if (!user) return null;
    return { user, stats, videos, cursor, hasMore };
  } catch { return null; }
}

async function fetchImage(url) {
  if (!url) return null;
  try {
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 8000 });
    const buf = await sharp(Buffer.from(res.data)).png().toBuffer();
    return await loadImage(buf);
  } catch { return null; }
}

async function renderProfileCard(user, stats, videos, page) {
  const W = 840;
  const pageVideos = videos.slice(page*6, page*6+6);
  const rows = pageVideos.length <= 3 ? 1 : 2;
  const H = rows === 1 ? 510 : 750;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#121318';
  ctx.fillRect(0,0,W,H);

  // avatar
  const avatarUrl = user.avatarLarger || user.avatarMedium || user.avatarThumb;
  const avatar = await fetchImage(avatarUrl);
  const ax = 40, ay = 30, as = 96;
  ctx.save();
  ctx.beginPath(); ctx.arc(ax+as/2, ay+as/2, as/2, 0, Math.PI*2); ctx.closePath(); ctx.clip();
  if (avatar) ctx.drawImage(avatar, ax, ay, as, as);
  else { ctx.fillStyle = '#2B2D31'; ctx.fillRect(ax,ay,as,as); }
  ctx.restore();

  // name
  ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 26px DejaVuSans, sans-serif';
  const name = user.nickname || user.uniqueId || '';
  ctx.fillText(name, ax+as+20, ay+30);
  if (user.verified) {
    const nx = ax+as+20+ctx.measureText(name).width+8;
    ctx.fillStyle = '#5865F2'; ctx.font = 'bold 18px DejaVuSans, sans-serif';
    ctx.fillText('✓', nx, ay+30);
  }
  ctx.fillStyle = '#949BA4'; ctx.font = '18px DejaVuSans, sans-serif';
  ctx.fillText('@'+(user.uniqueId||''), ax+as+20, ay+58);

  // stats pill
  const following = formatNum(stats.followingCount ?? user.followingCount);
  const followers = formatNum(stats.followerCount ?? user.followerCount);
  const likes = formatNum(stats.heartCount ?? user.heartCount);
  const pillY = ay+as+18;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  const pillW = 360, pillH = 44;
  ctx.beginPath(); ctx.roundRect(40, pillY, pillW, pillH, 22); ctx.fill();
  const items = [['Following', following],['Followers', followers],['Likes', likes]];
  let sx = 60;
  for (const [label, val] of items) {
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 16px DejaVuSans, sans-serif';
    ctx.fillText(val, sx, pillY+18);
    ctx.fillStyle = '#949BA4'; ctx.font = '12px DejaVuSans, sans-serif';
    ctx.fillText(label, sx, pillY+34);
    sx += 120;
  }

  // bio
  const bio = user.signature || '';
  ctx.fillStyle = '#B5BAC1'; ctx.font = '15px DejaVuSans, sans-serif';
  const words = bio.split(/\s+/);
  let line='', lines=[], maxW = W-80;
  for (const w of words) {
    const test = line ? line+' '+w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line=w; if (lines.length>=2) break; }
    else line=test;
  }
  if (line && lines.length<2) lines.push(line);
  lines.slice(0,2).forEach((l,i)=>ctx.fillText(l, 40, pillY+pillH+24+i*20));

  // divider
  const divY = pillY+pillH+70;
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(40, divY); ctx.lineTo(W-40, divY); ctx.stroke();

  // grid
  const gridTop = divY + 20;
  const tileW = 248, tileH = 216, gap = 12, radius = 12;
  const cols = 3;
  const imgs = await Promise.allSettled(pageVideos.map(p => fetchImage(p.cover || p.origin_cover || p.ai_dynamic_cover)));
  for (let i = 0; i < pageVideos.length; i++) {
    const col = i % cols, row = Math.floor(i/cols);
    const x = 40 + col*(tileW+gap);
    const y = gridTop + row*(tileH+gap);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, tileW, tileH, radius); ctx.clip();
    ctx.fillStyle = '#1E1F22'; ctx.fillRect(x,y,tileW,tileH);
    const img = imgs[i].status === 'fulfilled' ? imgs[i].value : null;
    if (img) ctx.drawImage(img, x, y, tileW, tileH);
    // gradient
    const grad = ctx.createLinearGradient(x, y+tileH-50, x, y+tileH);
    grad.addColorStop(0,'rgba(0,0,0,0)'); grad.addColorStop(1,'rgba(0,0,0,0.85)');
    ctx.fillStyle = grad; ctx.fillRect(x,y,tileW,tileH);
    // badge number
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.roundRect(x+8, y+8, 28, 24, 6); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 14px DejaVuSans, sans-serif';
    ctx.fillText(String(i+1), x+16, y+25);
    // views
    const post = pageVideos[i];
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 14px DejaVuSans, sans-serif';
    ctx.fillText('▶ ' + formatNum(post.play_count), x+10, y+tileH-10);
    ctx.restore();
  }

  return canvas.toBuffer('image/png');
}

async function downloadBuffer(playUrl, sessionId) {
  const cacheKey = `tiktok:${playUrl}`;
  const cached = sessionCache.get(cacheKey);
  if (cached) return cached;
  const res = await axios.get(playUrl, { responseType: 'arraybuffer', timeout: 30000 });
  let buffer = Buffer.from(res.data);
  if (buffer.length > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');
  if (buffer.length > COMPRESS_THRESHOLD_BYTES) {
    ensureTempDir();
    const inputPath = path.join(TEMP_DIR, `${sessionId}-${crypto.randomBytes(4).toString('hex')}-in.mp4`);
    const outputPath = path.join(TEMP_DIR, `${sessionId}-${crypto.randomBytes(4).toString('hex')}-out.mp4`);
    fs.writeFileSync(inputPath, buffer);
    try {
      await execFileAsync('ffmpeg', ['-y','-i',inputPath,'-vf','scale=-2:720','-b:v','2M','-b:a','128k','-c:v','libx264','-preset','veryfast','-c:a','aac','-movflags','+faststart',outputPath], { timeout: 60000, maxBuffer: 1024*1024*16 });
      const cb = fs.readFileSync(outputPath);
      if (cb.length <= MAX_FILE_BYTES) buffer = cb;
    } catch {} finally {
      if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
      if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    }
  }
  sessionCache.set(cacheKey, buffer);
  return buffer;
}

function preload(videos, idxs, sessionId) {
  for (const i of idxs) {
    const p = videos[i];
    if (p?.play) downloadBuffer(p.play, sessionId).catch(()=>{});
  }
}

module.exports = {
  name: 'reels',
  aliases: ['tt', 'ig'],
  description: 'Browse and watch public TikTok reels in Discord',
  usage: 'reels [tt|ig] <username>',
  permissions: 'Everyone',
  async execute(message, args, client) {
    const now = Date.now();
    const last = userCooldowns.get(message.author.id) || 0;
    if (now - last < COOLDOWN_MS) return sendError(message, 'Cooldown', `Wait ${Math.ceil((COOLDOWN_MS-(now-last))/1000)}s`);
    userCooldowns.set(message.author.id, now);

    const invoked = message.content.trim().slice(1).split(/\s+/)[0].toLowerCase();
    let tokens = args.slice();
    if (tokens[0] && ['reels','tt','ig'].includes(tokens[0].toLowerCase())) tokens.shift();
    let platform = 'tt', username = '';
    if (invoked === 'tt') { platform='tt'; username=tokens.join(' '); }
    else if (invoked === 'ig') { platform='ig'; username=tokens.join(' '); }
    else { if (tokens[0]==='tt'||tokens[0]==='ig') platform=tokens.shift(); username=tokens.join(' '); }
    username = username.replace(/^@+/,'').trim();
    if (!username) return sendError(message, 'Invalid Usage', `Usage: 'tt <username>`);
    if (INVALID_USERNAME_RE.test(username)) return sendError(message, 'Invalid Username', 'Invalid username.');

    let data = await fetchRapidApi(username);
    let videos=[], user={}, stats={}, hasMore=false;
    if (data) { user=data.user; stats=data.stats; videos=data.videos||[]; hasMore=data.hasMore; }
    else {
      try {
        const res = await execFileAsync(process.env.YTDLP_PATH||'yt-dlp', ['--flat-playlist','--dump-single-json','--playlist-end','30','--no-warnings', `https://www.tiktok.com/@${username}`], { timeout:25000, maxBuffer:1024*1024*16 });
        const d = JSON.parse(res.stdout);
        videos = (d.entries||[]).filter(Boolean).slice(0,30).map(e=>({ play:e.url, cover:e.thumbnail, play_count:e.view_count, title:e.title }));
        user = { uniqueId: username, nickname: username };
      } catch { return sendError(message, 'Failed', 'Could not fetch profile.'); }
    }

    const sessionId = `${message.author.id}-${Date.now()}`;
    let page = 0;
    let mode = 'profile';

    const profileButtons = () => {
      const rows = [];
      const b1 = new ButtonBuilder().setCustomId('reels:p1').setLabel('1').setStyle(ButtonStyle.Secondary);
      const b2 = new ButtonBuilder().setCustomId('reels:p2').setLabel('2').setStyle(ButtonStyle.Secondary);
      const b3 = new ButtonBuilder().setCustomId('reels:p3').setLabel('3').setStyle(ButtonStyle.Secondary);
      const b4 = new ButtonBuilder().setCustomId('reels:p4').setLabel('4').setStyle(ButtonStyle.Secondary);
      const b5 = new ButtonBuilder().setCustomId('reels:p5').setLabel('5').setStyle(ButtonStyle.Secondary);
      const r1 = new ActionRowBuilder().addComponents(b1,b2,b3,b4,b5);
      const b6 = new ButtonBuilder().setCustomId('reels:p6').setLabel('6').setStyle(ButtonStyle.Secondary);
      const more = new ButtonBuilder().setCustomId('reels:more').setLabel('More Videos ▶').setStyle(ButtonStyle.Primary);
      const close = new ButtonBuilder().setCustomId('reels:close').setLabel('✖ Close').setStyle(ButtonStyle.Danger);
      const r2 = new ActionRowBuilder().addComponents(b6, more, close);
      return [r1, r2];
    };

    const playerButtons = (idx) => new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('reels:prev').setLabel('◀ Prev').setStyle(ButtonStyle.Secondary).setDisabled(idx===0),
      new ButtonBuilder().setCustomId('reels:counter').setLabel(`${idx+1} / ${videos.length}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
      new ButtonBuilder().setCustomId('reels:next').setLabel('▶ Next').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('reels:profile').setLabel('← Profile').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('reels:close').setLabel('✖ Close').setStyle(ButtonStyle.Danger),
    );

    const png = await renderProfileCard(user, stats, videos, page);
    const att = new AttachmentBuilder(png, { name: 'profile.png' });
    const sentMsg = await message.reply({ files: [att], components: profileButtons(), allowedMentions: { repliedUser: false } }).catch(()=>null);
    if (!sentMsg) return;

    // preload 0 and 1
    preload(videos, [1,2,3], sessionId);

    let currentIdx = 0;
    const collector = sentMsg.createMessageComponentCollector({ filter: i => i.user.id === message.author.id, time: COLLECTOR_TIME });

    collector.on('collect', async (i) => {
      try {
        if (i.user.id !== message.author.id) { await i.reply({ content: 'Only author.', ephemeral: true }).catch(()=>{}); return; }
        await i.deferUpdate().catch(()=>{});
        const id = i.customId;
        if (id === 'reels:close') { await sentMsg.delete().catch(()=>{}); collector.stop('closed'); return; }
        if (id === 'reels:more') {
          page++;
          if ((page*6) >= videos.length) page = 0;
          const png2 = await renderProfileCard(user, stats, videos, page);
          const att2 = new AttachmentBuilder(png2, { name: 'profile.png' });
          await sentMsg.edit({ files: [att2], components: profileButtons(), attachments: [] }).catch(()=>{});
          preload(videos, [page*6+1, page*6+2, page*6+3], sessionId);
          return;
        }
        if (id === 'reels:profile') {
          mode = 'profile';
          const png2 = await renderProfileCard(user, stats, videos, page);
          const att2 = new AttachmentBuilder(png2, { name: 'profile.png' });
          await sentMsg.edit({ files: [att2], components: profileButtons(), attachments: [] }).catch(()=>{});
          return;
        }
        const m = id.match(/^reels:p(\d)$/);
        if (m) {
          const n = parseInt(m[1], 10) - 1 + page*6;
          if (n >= videos.length) return;
          mode = 'player';
          currentIdx = n;
          const post = videos[n];
          if (post?.play) {
            try {
              const buf = await downloadBuffer(post.play, sessionId);
              await message.reply({ files: [{ attachment: buf, name: 'video.mp4' }], allowedMentions: { repliedUser: false } }).catch(()=>{});
            } catch {}
          }
          await sentMsg.edit({ components: [playerButtons(currentIdx)] }).catch(()=>{});
          preload(videos, [currentIdx+1, currentIdx+2, currentIdx+3], sessionId);
          return;
        }
        if (id === 'reels:prev') {
          if (currentIdx > 0) currentIdx--;
          await sentMsg.edit({ components: [playerButtons(currentIdx)] }).catch(()=>{});
          preload(videos, [currentIdx+1, currentIdx+2, currentIdx+3], sessionId);
        } else if (id === 'reels:next') {
          if (currentIdx < videos.length - 1) currentIdx++;
          const post = videos[currentIdx];
          if (post?.play) {
            try {
              const buf = await downloadBuffer(post.play, sessionId);
              await message.reply({ files: [{ attachment: buf, name: 'video.mp4' }], allowedMentions: { repliedUser: false } }).catch(()=>{});
            } catch {}
          }
          await sentMsg.edit({ components: [playerButtons(currentIdx)] }).catch(()=>{});
          preload(videos, [currentIdx+1, currentIdx+2, currentIdx+3], sessionId);
        }
      } catch (err) { console.error('[REELS]', err); }
    });

    collector.on('end', (_, reason) => {
      if (reason !== 'closed') {
        const disabled = sentMsg.components.map(row => new ActionRowBuilder().addComponents(row.components.map(c => { if (c.setDisabled) c.setDisabled(true); return c; })));
        sentMsg.edit({ components: disabled }).catch(()=>{});
      }
    });
  },
};
