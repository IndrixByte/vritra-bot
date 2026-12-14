const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { COLORS } = require('../utils/ui.js');
const modLogService = require('./modLogService.js');

const CONFIG_PATH = './data/automodConfig.json';
const PROTECTED_PATH = './data/protected.json';
const TIMEOUT_DECAY_MS = 24 * 60 * 60 * 1000; // 24 hours
const DUPLICATE_WINDOW_MS = 10000;
const PRUNE_INTERVAL_MS = 5 * 60 * 1000;
const SPAM_TIMEOUT_LADDER = [10_000, 15_000, 30_000, 60_000, 300_000];
const SPAM_LABELS = ['10s', '15s', '30s', '60s', '5m'];

const DEFAULT_CONFIG = {
  enabled: false,
  expiresAt: null,
  timeouts: true,
  whitelist: [],
  badWords: ['nigger', 'rape', 'childporn'],
  spamThreshold: 5,
  spamWindow: 3000,
  duplicateThreshold: 3,
  inviteRegex: /(discord\.(gg|com\/invite|io)\/[a-zA-Z0-9]+)/i
};

const spamTracker = new Map();
const duplicateTracker = new Map();
const timeoutTracker = new Map();
const userOffenses = new Map();

function pruneTrackers() {
  const now = Date.now();
  for (const [key, timestamps] of spamTracker.entries()) {
    const active = timestamps.filter(ts => now - ts < 60000);
    if (active.length === 0) spamTracker.delete(key);
    else spamTracker.set(key, active);
  }
  for (const [key, messages] of duplicateTracker.entries()) {
    const active = messages.filter(m => now - m.time < DUPLICATE_WINDOW_MS);
    if (active.length === 0) duplicateTracker.delete(key);
    else duplicateTracker.set(key, active);
  }
  for (const [key, entry] of timeoutTracker.entries()) {
    if (!entry || now - entry.lastOffense >= TIMEOUT_DECAY_MS) {
      timeoutTracker.delete(key);
    }
  }
}

setInterval(pruneTrackers, PRUNE_INTERVAL_MS).unref();

let configCache = null;

function loadConfig() {
  if (configCache) return configCache;
  const config = readJSON(CONFIG_PATH, {});
  configCache = config && typeof config === 'object' ? config : {};
  return configCache;
}

function saveConfig(config) {
  configCache = config;
  return writeJSON(CONFIG_PATH, config);
}

function getGuildConfig(guildId) {
  const config = loadConfig();
  return config[guildId] || { ...DEFAULT_CONFIG };
}

function setGuildConfig(guildId, guildConfig) {
  const config = loadConfig();
  config[guildId] = { ...DEFAULT_CONFIG, ...guildConfig };
  return saveConfig(config);
}

function isEnabled(guildId) {
  const guildConfig = getGuildConfig(guildId);
  if (guildConfig.enabled && guildConfig.expiresAt && Date.now() >= guildConfig.expiresAt) {
    guildConfig.enabled = false;
    guildConfig.expiresAt = null;
    setGuildConfig(guildId, guildConfig);
    return false;
  }
  return !!guildConfig.enabled;
}

function setEnabled(guildId, enabled, expiresAt = null) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.enabled = enabled;
  guildConfig.expiresAt = expiresAt;
  return setGuildConfig(guildId, guildConfig);
}

function toggleEnabled(guildId) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.enabled = !guildConfig.enabled;
  guildConfig.expiresAt = null;
  setGuildConfig(guildId, guildConfig);
  return guildConfig.enabled;
}

function expireTimedAutomods() {
  const config = loadConfig();
  const now = Date.now();
  let changed = false;
  for (const guildConfig of Object.values(config)) {
    if (guildConfig && guildConfig.enabled && guildConfig.expiresAt && now >= guildConfig.expiresAt) {
      guildConfig.enabled = false;
      guildConfig.expiresAt = null;
      changed = true;
    }
  }
  if (changed) saveConfig(config);
  return changed;
}

function getTimeoutsSetting(guildId) {
  return getGuildConfig(guildId).timeouts;
}

function setTimeoutsSetting(guildId, timeouts) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.timeouts = timeouts;
  return setGuildConfig(guildId, guildConfig);
}

function getWhitelist(guildId) {
  return getGuildConfig(guildId).whitelist || [];
}

function addToWhitelist(guildId, userId) {
  const guildConfig = getGuildConfig(guildId);
  if (!guildConfig.whitelist.includes(userId)) {
    guildConfig.whitelist.push(userId);
    setGuildConfig(guildId, guildConfig);
  }
  return guildConfig.whitelist;
}

function removeFromWhitelist(guildId, userId) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.whitelist = guildConfig.whitelist.filter(id => id !== userId);
  setGuildConfig(guildId, guildConfig);
  return guildConfig.whitelist;
}

function isWhitelisted(guildId, userId) {
  return getWhitelist(guildId).includes(userId);
}

function isProtectedUser(guildId, userId) {
  const data = readJSON(PROTECTED_PATH, {});
  const ids = Array.isArray(data[guildId]) ? data[guildId] : [];
  return ids.includes(userId);
}

function checkSpam(message) {
  const guildConfig = getGuildConfig(message.guild.id);
  const key = `${message.guild.id}-${message.author.id}`;
  const now = Date.now();

  const existing = spamTracker.get(key) || [];
  const timestamps = existing.filter(ts => now - ts < guildConfig.spamWindow);
  timestamps.push(now);
  spamTracker.set(key, timestamps);

  return timestamps.length >= guildConfig.spamThreshold;
}

function checkDuplicate(message) {
  const guildConfig = getGuildConfig(message.guild.id);
  const key = `${message.guild.id}-${message.author.id}`;
  const content = message.content.toLowerCase().trim();
  const now = Date.now();

  const existing = duplicateTracker.get(key) || [];
  existing.push({ content, time: now });

  const recent = existing.filter(m => m.content === content && now - m.time < DUPLICATE_WINDOW_MS);
  duplicateTracker.set(key, recent);

  return recent.length >= guildConfig.duplicateThreshold;
}

function checkInvites(message) {
  const guildConfig = getGuildConfig(message.guild.id);
  const regex = guildConfig.inviteRegex instanceof RegExp ? guildConfig.inviteRegex : DEFAULT_CONFIG.inviteRegex;
  return regex.test(message.content);
}

function checkBadWords(message) {
  const guildConfig = getGuildConfig(message.guild.id);
  const content = message.content.toLowerCase();
  return guildConfig.badWords.some(word => content.includes(word));
}

async function applyTimeout(message, reason) {
  const guildConfig = getGuildConfig(message.guild.id);
  if (!guildConfig.timeouts) return false;

  try {
    const member = await message.guild.members.fetch(message.author.id);
    if (!member.moderatable) return false;

    const key = `${message.guild.id}-${message.author.id}`;
    const now = Date.now();
    const prev = timeoutTracker.get(key);
    const count = (prev && now - prev.lastOffense < TIMEOUT_DECAY_MS) ? prev.count + 1 : 1;
    timeoutTracker.set(key, { count, lastOffense: now });

    const durations = [60000, 300000, 900000, 3600000, 86400000];
    const duration = durations[Math.min(count - 1, durations.length - 1)];

    await member.timeout(duration, reason);

    member.client.users
      .send(member.id, {
        embeds: [
          new EmbedBuilder()
            .setColor(COLORS.red)
            .setAuthor({
              name: `${member.guild.name} · Automod`,
              iconURL: member.guild.iconURL({ size: 64 }) || member.client.user.displayAvatarURL({ size: 64 })
            })
            .setDescription('⏱︎ **You have been timed out**')
            .addFields(
              { name: 'Duration', value: duration, inline: true },
              { name: 'Reason', value: reason || 'Chat spam', inline: true },
              { name: 'Expires', value: `<t:${Math.floor((Date.now() + duration) / 1000)}:R>`, inline: true }
            )
            .setFooter({ text: 'Vritra Automod' })
            .setTimestamp()
        ]
      })
      .catch(() => {});

    return true;
  } catch (error) {
    console.error('Automod timeout error:', error);
    return false;
  }
}

async function handleSpam(message) {
  if (!message.guild || message.author.bot) return false;

  const guild = message.guild;
  const member = message.member || await guild.members.fetch(message.author.id).catch(() => null);
  if (!member) return false;

  if (guild.ownerId === member.id) return false;
  if (member.permissions?.has(PermissionFlagsBits.Administrator)) return false;
  if (member.permissions?.has(PermissionFlagsBits.ManageMessages)) return false;
  if (isWhitelisted(guild.id, member.id)) return false;
  if (isProtectedUser(guild.id, member.id)) return false;
  if (member.isCommunicationDisabled?.()) return false;
  if (!member.moderatable) return false;

  if (!checkSpam(message)) return false;

  const key = `${guild.id}-${member.id}`;
  spamTracker.delete(key);

  const step = userOffenses.get(key) ?? 0;
  const duration = SPAM_TIMEOUT_LADDER[step];
  const label = SPAM_LABELS[step];
  const reason = 'Automod: Chat spam';

  try {
    await member.timeout(duration, reason);
  } catch (error) {
    console.error('Automod spam timeout error:', error);
    return false;
  }

  member.client.users
    .send(member.id, {
      embeds: [
        new EmbedBuilder()
          .setColor(COLORS.red)
          .setAuthor({
              name: `${member.guild.name} · Automod`,
              iconURL: member.guild.iconURL({ size: 64 }) || member.client.user.displayAvatarURL({ size: 64 })
          })
          .setDescription('⏱︎ **You have been timed out**')
          .addFields(
            { name: 'Duration', value: label, inline: true },
            { name: 'Reason', value: reason || 'Chat spam', inline: true },
            { name: 'Expires', value: `<t:${Math.floor((Date.now() + duration) / 1000)}:R>`, inline: true }
          )
          .setFooter({ text: 'Vritra Automod' })
          .setTimestamp()
      ]
    })
    .catch(() => {});

  if (guild.members.me?.permissions.has(PermissionFlagsBits.ManageMessages)) {
    await message.delete().catch(() => {});
  }

  if (step >= SPAM_TIMEOUT_LADDER.length - 1) {
    userOffenses.set(key, 0);
  } else {
    userOffenses.set(key, step + 1);
  }

  try {
    const embed = new EmbedBuilder()
      .setColor(0x2B2D31)
      .setDescription(`⏱️ ${member}: Timed out for **${label}** (chat spam)`);
    const notice = await message.channel.send({
      embeds: [embed],
      allowedMentions: { parse: [], repliedUser: false }
    });
    setTimeout(() => notice.delete().catch(() => {}), 5000);
  } catch (error) {
    console.error('Automod spam notice error:', error);
  }

  try {
    await modLogService.logModAction(guild, {
      action: 'Automod Spam Timeout',
      target: member.user,
      moderator: guild.client.user,
      reason: `Chat spam — timed out for ${label}`,
      color: 0x2B2D31
    });
  } catch (error) {
    console.error('Automod spam log error:', error);
  }

  return true;
}

module.exports = {
  loadConfig,
  saveConfig,
  getGuildConfig,
  setGuildConfig,
  isEnabled,
  setEnabled,
  toggleEnabled,
  expireTimedAutomods,
  getTimeoutsSetting,
  setTimeoutsSetting,
  getWhitelist,
  addToWhitelist,
  removeFromWhitelist,
  isWhitelisted,
  isProtectedUser,
  checkSpam,
  checkDuplicate,
  checkInvites,
  checkBadWords,
  applyTimeout,
  handleSpam,
  pruneTrackers,
  SPAM_TIMEOUT_LADDER,
  userOffenses,
  spamTracker
};