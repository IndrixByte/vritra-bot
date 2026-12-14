const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const axios = require('axios');
const { sendError } = require('../utils/ui.js');

const execFileAsync = promisify(execFile);
const MAX_URLS = 5;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const TIKWM_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'application/json',
  'Referer': 'https://www.tikwm.com/',
};

function extractUrls(args) {
  const joined = args.join(' ');
  const matches = joined.match(/https?:\/\/[^\s<>()]+/gi) || [];
  const unique = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[),.;!?]+$/, '');
    try {
      const parsed = new URL(cleaned);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !unique.includes(parsed.href)) {
        unique.push(parsed.href);
      }
    } catch {
      // ignore invalid URLs
    }
    if (unique.length >= MAX_URLS) break;
  }
  return unique;
}

async function fetchFromCobalt(url) {
  const res = await axios.post(
    'https://api.cobalt.tools/',
    { url },
    {
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      timeout: 3500,
    }
  ).catch(() => null);

  return res?.data?.url || null;
}

async function runYtDlp(url, outputPath) {
  await execFileAsync(
    'yt-dlp',
    [
      '--no-playlist',
      '--no-warnings',
      '--force-ipv4',
      '--concurrent-fragments', '4',
      '--retries', '1',
      '--fragment-retries', '1',
      '--socket-timeout', '8',
      '--max-filesize', '25M',
      '-f', 'b[ext=mp4][filesize<25M]/bv*[ext=mp4][filesize<22M]+ba[ext=m4a][filesize<5M]/b[filesize<25M]/bv*+ba/b',
      '--merge-output-format', 'mp4',
      '-o', outputPath,
      url,
    ],
    { timeout: 25000, maxBuffer: 1024 * 1024 * 10 }
  );

  if (!fs.existsSync(outputPath)) {
    throw new Error('NO_MP4_OUTPUT');
  }
}

let tikwmQueue = Promise.resolve();
let lastTikwmRequestAt = 0;

function enqueueTikwmApi(url) {
  const run = async () => {
    const waitMs = Math.max(0, 1050 - (Date.now() - lastTikwmRequestAt));
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
    lastTikwmRequestAt = Date.now();

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
        headers: TIKWM_HEADERS,
        signal: AbortSignal.timeout(8000),
      }).catch(() => ({ ok: false }));

      if (!res.ok) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1050));
          lastTikwmRequestAt = Date.now();
          continue;
        }
        return null;
      }

      const data = await res.json().catch(() => null);
      if (!data || data.code === -1) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 1050));
          lastTikwmRequestAt = Date.now();
          continue;
        }
        return null;
      }

      if (data.code !== 0 || !data.data?.play) return null;
      return data.data;
    }
    return null;
  };

  const next = tikwmQueue.then(run, run);
  tikwmQueue = next.catch(() => null);
  return next;
}

async function fetchFromTikWm(url) {
  const meta = await enqueueTikwmApi(url);
  if (!meta) return null;

  const candidates = [meta.play];
  if (meta.wmplay) candidates.push(meta.wmplay);

  let lastErr;
  for (const playUrl of candidates) {
    try {
      const dl = await fetch(playUrl, { signal: AbortSignal.timeout(15000) });
      if (!dl.ok) continue;

      const contentLen = Number(dl.headers.get('content-length') || 0);
      if (contentLen > MAX_FILE_BYTES) {
        const err = new Error('FILE_TOO_LARGE');
        err.fileSizeMB = (contentLen / 1024 / 1024).toFixed(1);
        lastErr = err;
        continue;
      }

      const buffer = Buffer.from(await dl.arrayBuffer());
      if (buffer.length > MAX_FILE_BYTES) {
        const err = new Error('FILE_TOO_LARGE');
        err.fileSizeMB = (buffer.length / 1024 / 1024).toFixed(1);
        lastErr = err;
        continue;
      }

      return { attachment: buffer, name: 'video.mp4', size: buffer.length, tempPath: null };
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return null;
}

async function downloadSingleVideo(url, tempDir) {
  let isTikTok = false;
  let hostname = '';
  try {
    hostname = new URL(url).hostname;
    isTikTok = /(^|\.)(tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)$/i.test(hostname);
  } catch {
    isTikTok = /tiktok\.com/.test(url);
  }

  if (isTikTok) {
    let tooLarge = false;
    try {
      const r = await fetchFromTikWm(url);
      if (r) return r;
    } catch (err) {
      if (err?.message === 'FILE_TOO_LARGE') tooLarge = true;
    }
    if (tooLarge) throw new Error('FILE_TOO_LARGE');
  }

  if (/instagram\.com/i.test(hostname || url)) {
    const cobaltUrl = await fetchFromCobalt(url);
    if (cobaltUrl) {
      return {
        attachment: cobaltUrl,
        name: 'video.mp4',
        size: 0,
        tempPath: null,
      };
    }
  }

  const fileId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const outputPath = path.join(tempDir, `${fileId}.mp4`);

  await runYtDlp(url, outputPath);

  const stats = fs.statSync(outputPath);
  if (stats.size > MAX_FILE_BYTES) {
    fs.unlinkSync(outputPath);
    const err = new Error('FILE_TOO_LARGE');
    err.fileSizeMB = (stats.size / 1024 / 1024).toFixed(1);
    throw err;
  }

  return {
    attachment: outputPath,
    name: 'video.mp4',
    size: stats.size,
    tempPath: outputPath,
  };
}

module.exports = {
  name: 'mp4',
  aliases: ['ytdl', 'download'],
  description: 'Download videos from URLs (fast parallel download, sent 1 by 1)',
  usage: 'mp4 <url1> [url2 ... url5]',
  async execute(message, args, client) {
    const urls = extractUrls(args);
    if (urls.length === 0) {
      return sendError(message, 'Invalid Usage', 'Provide 1 to 5 valid video URLs.');
    }

    const tempDir = path.join(__dirname, '../../temp_downloads');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

    await message.channel.sendTyping().catch(() => {});

    let sentCount = 0;
    let sendChain = Promise.resolve();
    const failures = [];

    const enqueueSend = (fn) => {
      const next = sendChain.then(fn, fn);
      sendChain = next.catch(() => {});
      return next;
    };

    await Promise.all(
      urls.map(async (url, idx) => {
        let item = null;
        try {
          item = await downloadSingleVideo(url, tempDir);
          if (urls.length > 1) item.name = `video_${idx + 1}.mp4`;

          await enqueueSend(async () => {
            const isFirst = sentCount === 0;
            const sendFn = isFirst ? message.reply.bind(message) : message.channel.send.bind(message.channel);
            await sendFn({
              files: [{ attachment: item.attachment, name: item.name }],
              allowedMentions: { repliedUser: false },
            });
            sentCount++;
          });
        } catch (err) {
          console.error('[mp4 error]:', url, err?.message || err);
          failures.push({ url, error: err });
        } finally {
          if (item?.tempPath && fs.existsSync(item.tempPath)) {
            fs.unlink(item.tempPath, () => {});
          }
        }
      })
    );

    await sendChain;

    if (sentCount === 0 && failures.length > 0) {
      const firstErr = failures[0].error;
      const msgStr = (firstErr?.stderr || firstErr?.message || '').toString();
      if (firstErr?.message === 'FILE_TOO_LARGE' || firstErr?.status === 413 || /too large|entity too large/i.test(msgStr)) {
        const sizeText = firstErr?.fileSizeMB ? `${firstErr.fileSizeMB}MB exceeds` : 'File exceeds';
        await sendError(message, 'File Too Large', `${sizeText} Discord's 25MB limit.`);
      } else if (/This content isn't available to everyone|login required/i.test(msgStr)) {
        await sendError(message, 'Instagram Error', 'This Reel is age-restricted, private, or requires a login to view.');
      } else if (firstErr?.code === 'ENOENT' || firstErr?.code === 127) {
        await sendError(message, 'Download Failed', 'The server does not have `yt-dlp` installed.');
      } else {
        await sendError(message, 'Download Failed', `Could not download ${failures.length === 1 ? 'that URL' : 'those URLs'}.`);
      }
    }
  },
};