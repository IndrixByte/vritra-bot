const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const axios = require('axios');
const { sendError, brandEmbed } = require('../utils/ui.js');
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
} = require('discord.js');

const execFileAsync = promisify(execFile);
const PREFIX = "'";
const EMBED_COLOR = 0x2B2D31;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const COMPRESS_THRESHOLD_BYTES = 24 * 1024 * 1024;
const TEMP_DIR = path.join(__dirname, '../../temp_downloads');
const COOLDOWN_MS = 15 * 1000;
const COLLECTOR_TIME = 3 * 60 * 1000;
const MAX_CACHE_PER_SESSION = 12;

const userCooldowns = new Map();
const sessionCache = new Map(); // sessionId -> Map<cacheKey, Buffer> (LRU, max 12)
const pendingDownloads = new Map(); // cacheKey -> Promise<Buffer> (in-flight dedup)

const TIKWM_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'application/json',
  'Referer': 'https://www.tikwm.com/',
};

function ensureTempDir() {
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function formatNum(n) {
  if (n === undefined || n === null) return '0';
  const num = Number(n);
  if (!Number.isFinite(num)) return '0';
  if (num >= 1_000_000_000) return (num / 1_000_000_000).toFixed(1).replace(/\.0$/, '') + 'B';
  if (num >= 1_000_000) return (num / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (num >= 1_000) return (num / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return num.toString();
}

function mapVideo(v) {
  return {
    play: v.play,
    wmplay: v.wmplay,
    size: v.size,
    title: v.title,
    author: v.author,
    digg_count: v.digg_count,
    play_count: v.play_count,
    comment_count: v.comment_count,
  };
}

async function fetchTikwm(topic) {
  const url = topic
    ? `https://www.tikwm.com/api/feed/search?keywords=${encodeURIComponent(topic)}&count=30`
    : 'https://www.tikwm.com/api/feed/list?region=US&count=30';
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: TIKWM_HEADERS, signal: AbortSignal.timeout(15000) }).catch(() => ({ ok: false }));
    if (!res.ok) { if (attempt === 0) { await new Promise(r => setTimeout(r, 1500)); continue; } return null; }
    const text = await res.text().catch(() => '');
    if (text.trim().startsWith('<!DOCTYPE')) return null;
    let data; try { data = JSON.parse(text); } catch { return null; }
    if (!data) { if (attempt === 0) { await new Promise(r => setTimeout(r, 1500)); continue; } return null; }
    if (data.code === -1) { if (attempt === 0) { await new Promise(r => setTimeout(r, 1500)); continue; } return null; }
    if (data.code !== 0) return null;
    const videos = topic ? (data.data?.videos || []) : (data.data || []);
    return { videos: videos.map(mapVideo), cursor: null, hasMore: false };
  }
  return null;
}

async function fetchRapidApi(topic, cursor) {
  if (!process.env.RAPIDAPI_KEY) return null;
  const headers = { 'x-rapidapi-key': process.env.RAPIDAPI_KEY, 'x-rapidapi-host': 'tiktok-scraper7.p.rapidapi.com' };
  try {
    let res;
    if (topic) {
      res = await axios.get('https://tiktok-scraper7.p.rapidapi.com/feed/search', {
        params: { keywords: topic, count: 30, region: 'US', ...(cursor ? { cursor } : {}) },
        headers, timeout: 15000,
      });
    } else {
      res = await axios.get('https://tiktok-scraper7.p.rapidapi.com/feed/list', {
        params: { region: 'US', count: 30, ...(cursor ? { cursor } : {}) },
        headers, timeout: 15000,
      });
    }
    const data = res.data?.data || {};
    const videos = data.videos || [];
    return { videos: videos.map(mapVideo), cursor: data.cursor || null, hasMore: Boolean(data.hasMore) };
  } catch { return null; }
}

async function fetchYtShorts(topic) {
  try {
    const { stdout } = await execFileAsync('yt-dlp', ['--flat-playlist', '--dump-single-json', '--no-warnings', `ytsearch8:${topic || 'viral'} #shorts`], { timeout: 20000, maxBuffer: 1024 * 1024 * 16 });
    const data = JSON.parse(stdout);
    const entries = data.entries || [];
    return { videos: entries.map(e => ({ webpage_url: e.url || e.webpage_url, title: e.title, author: { unique_id: e.uploader || e.channel, avatar: undefined }, digg_count: e.like_count, play_count: e.view_count, comment_count: e.comment_count })), cursor: null, hasMore: false };
  } catch { return null; }
}

async function fetchBatch(topic, cursor) {
  let result = await fetchRapidApi(topic, cursor);
  if (result && result.videos.length) return result;
  result = await fetchTikwm(topic);
  if (result && result.videos.length) return result;
  result = await fetchYtShorts(topic);
  return result;
}

async function compressWithFfmpeg(inputPath, outputPath) {
  await execFileAsync('ffmpeg', ['-y', '-i', inputPath, '-vf', 'scale=-2:720', '-b:v', '2M', '-b:a', '128k', '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-movflags', '+faststart', outputPath], { timeout: 60000, maxBuffer: 1024 * 1024 * 16 });
}

function getSessionCache(sessionId) {
  let sess = sessionCache.get(sessionId);
  if (!sess) {
    sess = new Map();
    sessionCache.set(sessionId, sess);
  }
  return sess;
}

async function downloadBuffer(video, sessionId) {
  const cacheKey = `fyp:${video.play || video.webpage_url}`;
  const sessCache = getSessionCache(sessionId);
  if (sessCache.has(cacheKey)) return sessCache.get(cacheKey);
  if (pendingDownloads.has(cacheKey)) return pendingDownloads.get(cacheKey);

  const promise = (async () => {
    let buffer;
    if (video.play) {
      let playUrl = video.play;
      if (video.wmplay && (!video.size || video.size > 3 * 1024 * 1024)) playUrl = video.wmplay;
      const res = await axios.get(playUrl, { responseType: 'arraybuffer', timeout: 10000 });
      buffer = Buffer.from(res.data);
      if (buffer.length > 15 * 1024 * 1024 && video.wmplay && playUrl !== video.wmplay) {
        try {
          const r2 = await axios.get(video.wmplay, { responseType: 'arraybuffer', timeout: 10000 });
          const b2 = Buffer.from(r2.data);
          if (b2.length < buffer.length) buffer = b2;
        } catch {}
      }
    } else {
      ensureTempDir();
      const outputPath = path.join(TEMP_DIR, `${sessionId}-${crypto.randomBytes(4).toString('hex')}.mp4`);
      await execFileAsync('yt-dlp', ['--no-warnings', '--retries', '2', '--max-filesize', '25M', '-f', 'best[ext=mp4]/bv*[filesize<25M]+ba/best', '--merge-output-format', 'mp4', '-o', outputPath, video.webpage_url], { timeout: 10000, maxBuffer: 1024 * 1024 * 16 });
      buffer = fs.readFileSync(outputPath);
      fs.unlinkSync(outputPath);
    }
    if (buffer.length > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');
    if (buffer.length > COMPRESS_THRESHOLD_BYTES) {
      ensureTempDir();
      const inputPath = path.join(TEMP_DIR, `${sessionId}-${crypto.randomBytes(4).toString('hex')}-in.mp4`);
      const outputPath = path.join(TEMP_DIR, `${sessionId}-${crypto.randomBytes(4).toString('hex')}-out.mp4`);
      fs.writeFileSync(inputPath, buffer);
      try {
        await compressWithFfmpeg(inputPath, outputPath);
        const compressed = fs.readFileSync(outputPath);
        if (compressed.length <= MAX_FILE_BYTES) buffer = compressed;
      } catch {} finally {
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      }
    }
    // LRU store, max 12 per session
    if (sessCache.has(cacheKey)) sessCache.delete(cacheKey);
    sessCache.set(cacheKey, buffer);
    if (sessCache.size > MAX_CACHE_PER_SESSION) {
      const oldest = sessCache.keys().next().value;
      sessCache.delete(oldest);
    }
    return buffer;
  })();

  pendingDownloads.set(cacheKey, promise);
  try { return await promise; } finally { pendingDownloads.delete(cacheKey); }
}

function preloadIndex(videos, idx, sessionId) {
  const sessCache = getSessionCache(sessionId);
  for (const offset of [1, 2, 3]) {
    const target = idx + offset;
    if (target >= videos.length) continue;
    const video = videos[target];
    const cacheKey = `fyp:${video.play || video.webpage_url}`;
    if (sessCache.has(cacheKey) || pendingDownloads.has(cacheKey)) continue;
    downloadBuffer(video, sessionId).catch(() => {});
  }
}

function buildEmbed(video, idx, total) {
  const authorName = video.author?.unique_id || 'tiktok';
  const embed = new EmbedBuilder().setColor(EMBED_COLOR)
    .setAuthor({ name: `@${authorName}`, iconURL: video.author?.avatar, url: video.play ? `https://www.tiktok.com/@${authorName}` : (video.webpage_url || '') })
    .setDescription(video.title ? video.title.slice(0, 200) : null)
    .setFooter({ text: `♥ ${formatNum(video.digg_count)}  ▶ ${formatNum(video.play_count)}  💬 ${formatNum(video.comment_count)}  •  ${idx + 1}/${total}` });
  return brandEmbed(embed, null);
}

function buildButtons(current, total, hasMore) {
  const last = current === total - 1;
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('fyp:prev').setLabel('◀ Prev').setStyle(ButtonStyle.Secondary).setDisabled(current === 0),
    new ButtonBuilder().setCustomId('fyp:indicator').setLabel(`${current + 1} / ${total}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
    new ButtonBuilder().setCustomId('fyp:next').setLabel('▶ Next').setStyle(ButtonStyle.Secondary).setDisabled(last && !hasMore),
    new ButtonBuilder().setCustomId('fyp:close').setLabel('✖ Close').setStyle(ButtonStyle.Danger)
  );
}

module.exports = {
  name: 'fyp', aliases: [], description: 'Browse TikTok FYP or search videos by topic', usage: "fyp [tt] [topic]", permissions: 'Everyone',
  async execute(message, args, client) {
    const now = Date.now();
    const last = userCooldowns.get(message.author.id) || 0;
    if (now - last < COOLDOWN_MS) return sendError(message, 'Cooldown', `Please wait ${Math.ceil((COOLDOWN_MS - (now - last)) / 1000)}s.`);
    userCooldowns.set(message.author.id, now);

    let tokens = [...args];
    if (tokens[0]?.toLowerCase() === 'fyp') tokens.shift();
    if (tokens[0]?.toLowerCase() === 'tt') tokens.shift();
    const topic = tokens.join(' ').trim();
    const topicKey = topic || 'fyp';

    await message.channel.sendTyping().catch(() => {});

    // persistent seen state
    const seenPath = path.join(__dirname, '../../data/fyp_seen.json');
    let store = {};
    try { store = JSON.parse(fs.readFileSync(seenPath,'utf8')); } catch {}
    const key = `${message.author.id}:${topicKey}`;
    let state = store[key] || { seenIds: [], cursor: 0, pool: [] };
    const vidId = (v) => String(v.video_id || v.id || v.aweme_id || v.play || '');
    state.pool = (state.pool || []).filter(v => !state.seenIds.includes(vidId(v)));

    if (state.pool.length < 5) {
      const res = await fetchRapidApi(topic, state.cursor);
      if (res && res.videos && res.videos.length) {
        const fresh = res.videos.filter(v => !state.seenIds.includes(vidId(v)));
        // shuffle
        for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [fresh[i],fresh[j]] = [fresh[j],fresh[i]]; }
        state.pool.push(...fresh);
        state.cursor = res.cursor || state.cursor;
      } else {
        state.cursor = 0;
      }
    }

    let first = { videos: state.pool, cursor: state.cursor, hasMore: true };
    if (!first.videos.length) {
      const fb = await fetchBatch(topic, null);
      if (fb) first = fb;
    }
    if (!first || !first.videos.length) return sendError(message, 'No Videos Found', 'Could not load TikTok videos for that topic.');

    const sessionId = `${message.author.id}-${Date.now()}`;
    let videos = [...first.videos];
    let cursor = first.cursor;
    let hasMore = first.hasMore;
    let current = 0;
    let loading = false;

    // mark first seen
    if (videos[0]) {
      const id0 = vidId(videos[0]);
      if (!state.seenIds.includes(id0)) state.seenIds.push(id0);
      if (state.seenIds.length > 500) state.seenIds = state.seenIds.slice(-500);
      state.pool = state.pool.filter(v => vidId(v) !== id0);
    }
    store[key] = state;
    try { fs.writeFileSync(seenPath, JSON.stringify(store)); } catch {}

    let initialBuffer = null;
    try { initialBuffer = await downloadBuffer(videos[0], sessionId); } catch {}
    const sentMsg = await message.reply({
      files: initialBuffer ? [new AttachmentBuilder(initialBuffer, { name: 'fyp.mp4' })] : [],
      embeds: [buildEmbed(videos[0], 0, videos.length)],
      components: [buildButtons(0, videos.length, hasMore)],
      allowedMentions: { repliedUser: false },
    }).catch(() => null);
    if (!sentMsg) return;

    const collector = sentMsg.createMessageComponentCollector({ filter: (i) => i.user.id === message.author.id, idle: COLLECTOR_TIME });

    const refresh = async (newIndex) => {
      current = newIndex;
      try {
        const buffer = await downloadBuffer(videos[current], sessionId);
        await sentMsg.edit({ embeds: [buildEmbed(videos[current], current, videos.length)], components: [buildButtons(current, videos.length, hasMore)], files: [new AttachmentBuilder(buffer, { name: 'fyp.mp4' })] });
      } catch (err) {
        await sentMsg.edit({ embeds: [buildEmbed(videos[current], current, videos.length)], components: [buildButtons(current, videos.length, hasMore)], files: [] }).catch(() => {});
      }
      preloadIndex(videos, current, sessionId);
    };

    const loadMore = async () => {
      if (loading || !hasMore || !cursor) return false;
      loading = true;
      try {
        const next = await fetchBatch(topic, cursor);
        if (next && next.videos.length) {
          videos.push(...next.videos);
          cursor = next.cursor;
          hasMore = next.hasMore;
          loading = false;
          return true;
        }
      } catch {} finally {
        loading = false;
      }
      return false;
    };

    // initial preload
    preloadIndex(videos, 0, sessionId);

    collector.on('collect', async (i) => {
      try {
        await i.deferUpdate().catch(() => {});
        if (i.customId === 'fyp:prev') {
          if (current > 0) await refresh(current - 1);
        } else if (i.customId === 'fyp:next') {
          if (current < videos.length - 1) {
            await refresh(current + 1);
          } else if (hasMore && cursor) {
            const ok = await loadMore();
            if (ok) await refresh(current + 1);
          }
        } else if (i.customId === 'fyp:close') {
          await sentMsg.delete().catch(() => {});
          collector.stop('closed');
        }
      } catch (err) { console.error('[FYP]', err); }
    });
    collector.on('end', () => {
      sessionCache.delete(sessionId);
    });
  },
};
