const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS } = require('../utils/ui.js');

const SCAM_CONFIG_PATH = './data/scam_guard.json';
const CHANNEL_THRESHOLD = 3;
const WINDOW_MS = 10000;

const PHISHING_PATTERNS = [
  /dlscord\./i,
  /discorcl\./i,
  /disc0rd\./i,
  /discord-nitro/i,
  /nitro-?gift/i,
  /steamcommunnity\./i,
  /steancommunity\./i
];

// key: `${guildId}:${userId}:${url}` -> [{ channelId, message, timestamp }]
const linkBlastTracker = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [key, entries] of linkBlastTracker.entries()) {
    const active = entries.filter(e => now - e.timestamp <= WINDOW_MS);
    if (active.length === 0) linkBlastTracker.delete(key);
    else linkBlastTracker.set(key, active);
  }
}, 60000).unref();

function getGuildConfig(guildId) {
  const data = readJSON(SCAM_CONFIG_PATH, {});
  const cfg = data[guildId] || {};
  return {
    enabled: cfg.enabled !== undefined ? !!cfg.enabled : true,
    action: cfg.action || 'timeout' // 'timeout' | 'kick' | 'delete'
  };
}

function setGuildConfig(guildId, updates) {
  const data = readJSON(SCAM_CONFIG_PATH, {});
  data[guildId] = { ...getGuildConfig(guildId), ...updates };
  writeJSON(SCAM_CONFIG_PATH, data);
  return data[guildId];
}

function extractUrls(content) {
  const matches = content.match(/https?:\/\/[^\s<>()]+/gi) || [];
  return [...new Set(matches.map(u => u.toLowerCase().replace(/[),.;!?]+$/, '')))];
}

async function handleMessage(message) {
  if (!message.guild || message.author.bot) return false;
  if (message.member?.permissions.has('Administrator')) return false;

  const cfg = getGuildConfig(message.guild.id);
  if (!cfg.enabled) return false;

  const urls = extractUrls(message.content);
  if (urls.length === 0) return false;

  const now = Date.now();
  let triggeredReason = null;
  let messagesToDelete = [message];

  // 1. Check known phishing lookalike domains immediately
  for (const url of urls) {
    if (PHISHING_PATTERNS.some(rx => rx.test(url))) {
      triggeredReason = `Phishing/scam link detected (${url.slice(0, 80)})`;
      break;
    }
  }

  // 2. Check cross-channel link blast (same URL across 3+ channels in 10s)
  if (!triggeredReason) {
    for (const url of urls) {
      const key = `${message.guild.id}:${message.author.id}:${url}`;
      const existing = (linkBlastTracker.get(key) || []).filter(e => now - e.timestamp <= WINDOW_MS);
      existing.push({ channelId: message.channel.id, message, timestamp: now });
      linkBlastTracker.set(key, existing);

      const distinctChannels = new Set(existing.map(e => e.channelId));
      if (distinctChannels.size >= CHANNEL_THRESHOLD) {
        triggeredReason = `Compromised account behavior: blasted same link across ${distinctChannels.size} channels in ${WINDOW_MS / 1000}s`;
        messagesToDelete = existing.map(e => e.message);
        linkBlastTracker.delete(key);
        break;
      }
    }
  }

  if (!triggeredReason) return false;

  for (const msg of messagesToDelete) {
    await msg.delete().catch(() => {});
  }

  let outcome = 'Deleted message(s)';
  if (cfg.action === 'kick' && message.member?.kickable) {
    await message.member.kick(`[ScamGuard] ${triggeredReason}`).catch(() => {});
    outcome = 'Deleted + Kicked';
  } else if (cfg.action === 'timeout' && message.member?.moderatable) {
    await message.member.timeout(60 * 60 * 1000, `[ScamGuard] ${triggeredReason}`).catch(() => {});
    outcome = 'Deleted + 1h Timeout';
  }

  const logChannel = message.guild.channels.cache.find(
    c => c.isTextBased() && ['mod-log', 'mod-logs', 'audit-log', 'audit-logs'].includes(c.name)
  );
  if (logChannel) {
    const embed = new EmbedBuilder()
      .setTitle('⚠︎ Compromised Account / Scam Blocked')
      .setColor(COLORS.deepRed)
      .addFields(
        { name: 'User', value: `${message.author.tag} (${message.author.id})`, inline: true },
        { name: 'Action', value: outcome, inline: true },
        { name: 'Reason', value: triggeredReason, inline: false }
      )
      .setTimestamp();
    await logChannel.send({ embeds: [embed] }).catch(() => {});
  }

  return true;
}

module.exports = {
  getGuildConfig,
  setGuildConfig,
  handleMessage
};
