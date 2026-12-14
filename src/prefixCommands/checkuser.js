const axios = require('axios');
const { EmbedBuilder } = require('discord.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');

const EMBED_COLOR = 0x2B2D31;
const HANDLE_RE = /^[a-zA-Z0-9._-]{2,32}$/;
const COMMAND_TOKENS = new Set(['checkuser', 'username', 'cu']);
const COOLDOWN_MS = 10_000;
const REQUEST_TIMEOUT_MS = 5000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const SOFT404_RE = /not found|page not found|user not found|account doesn.t exist|doesn.t exist|nothing here|profile not found|invalid user|user was not found|this page isn.t available/i;

const cooldowns = new Map();

const PLATFORMS = [
  { name: 'GitHub', url: (h) => `https://github.com/${h}` },
  { name: 'Reddit', url: (h) => `https://www.reddit.com/user/${h}/` },
  { name: 'YouTube', url: (h) => `https://www.youtube.com/@${h}` },
  { name: 'Twitch', url: (h) => `https://www.twitch.tv/${h}` },
  { name: 'Linktree', url: (h) => `https://linktr.ee/${h}` },
  { name: 'Chess.com', url: (h) => `https://www.chess.com/member/${h}` },
  { name: 'SoundCloud', url: (h) => `https://soundcloud.com/${h}` },
  { name: 'Roblox', url: (h) => `https://www.roblox.com/user.aspx?username=${encodeURIComponent(h)}` },
  { name: 'GitLab', url: (h) => `https://gitlab.com/${h}` },
  { name: 'Pinterest', url: (h) => `https://www.pinterest.com/${h}/` },
];

function extractTitle(html) {
  const m = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].trim() : '';
}

function isSoft404(title) {
  return SOFT404_RE.test(title);
}

function checkPlatform(platform, handle) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  return axios.get(platform.url(handle), {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
    signal: controller.signal,
    maxRedirects: 5,
    validateStatus: () => true,
  })
    .then((res) => {
      clearTimeout(timer);
      const status = res.status;
      const title = extractTitle(res.data);
      if (status === 200 && !isSoft404(title)) {
        return { kind: 'found', platform: platform.name, url: platform.url(handle) };
      }
      if (status === 404) return { kind: 'notfound', platform: platform.name };
      return { kind: 'blocked', platform: platform.name, reason: `HTTP ${status}` };
    })
    .catch((err) => {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        return { kind: 'blocked', platform: platform.name, reason: 'Timeout' };
      }
      if (err.response) {
        const s = err.response.status;
        if (s === 404) return { kind: 'notfound', platform: platform.name };
        if (s === 403 || s === 429) return { kind: 'blocked', platform: platform.name, reason: `HTTP ${s}` };
        return { kind: 'blocked', platform: platform.name, reason: `HTTP ${s || '?'}` };
      }
      return { kind: 'blocked', platform: platform.name, reason: 'Network error' };
    });
}

module.exports = {
  name: 'checkuser',
  aliases: ['username', 'cu'],
  description: 'Check where a public handle exists across platforms',
  usage: 'checkuser <handle>',
  permissions: 'Everyone',
  async execute(message, args, client) {
    let raw = (args.join(' ') || '').trim();
    raw = raw.replace(/^(checkuser|username|cu)\b\s*/i, '').replace(/^@+/, '');
    if (!raw) {
      return sendError(message, 'Missing Handle', 'Usage: `\'checkuser <handle>`');
    }
    if (!HANDLE_RE.test(raw)) {
      return sendError(message, 'Invalid Handle', 'Handle must be 2–32 characters (letters, numbers, `.`, `_`, `-`).');
    }

    const userId = message.author.id;
    const now = Date.now();
    const last = cooldowns.get(userId) || 0;
    if (now - last < COOLDOWN_MS) {
      const wait = Math.ceil((COOLDOWN_MS - (now - last)) / 1000);
      return sendError(message, 'Slow Down', `Please wait ${wait}s before using \`'checkuser\` again.`);
    }
    cooldowns.set(userId, now);

    const checking = await message.reply({ embeds: [brandEmbed(new EmbedBuilder()
      .setDescription(`> ◷ Checking **@${raw}** across platforms...`)
      .setColor(EMBED_COLOR), client)], allowedMentions: { repliedUser: false } }).catch(() => null);
    if (!checking) return;

    const results = await Promise.allSettled(PLATFORMS.map((p) => checkPlatform(p, raw)));

    const found = [];
    const notFound = [];
    const blocked = [];

    for (const settled of results) {
      if (settled.status !== 'fulfilled') {
        blocked.push('Unknown (Request failed)');
        continue;
      }
      const r = settled.value;
      if (r.kind === 'found') {
        found.push(`[${r.platform}](${r.url})`);
      } else if (r.kind === 'notfound') {
        notFound.push(r.platform);
      } else {
        blocked.push(`${r.platform} (${r.reason || 'Blocked'})`);
      }
    }

    const embed = brandEmbed(new EmbedBuilder()
      .setTitle(`Handle Check — @${raw}`)
      .setColor(EMBED_COLOR)
      .addFields(
        { name: `Found [${found.length}]`, value: found.length ? found.join('\n') : '*None*', inline: false },
        { name: `Not Found [${notFound.length}]`, value: notFound.length ? notFound.join('\n') : '*None*', inline: false },
      )
      .setFooter({ text: `Blocked / Unknown: ${blocked.length}` }), client);

    await checking.edit({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
  },
};
