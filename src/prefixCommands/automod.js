const { EmbedBuilder } = require('discord.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { resolveUser } = require('../utils/resolve.js');
const { brandEmbed, sendAction } = require('../utils/ui.js');
const { readJSON, writeJSON } = require('../utils/storage.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xed4245;

const CONFIG_PATH = './data/automodConfig.json';
const TIMEOUT_DECAY_MS = 24 * 60 * 60 * 1000; // 24 hours
const DUPLICATE_WINDOW_MS = 10000;
const PRUNE_INTERVAL_MS = 5 * 60 * 1000;

const TIMEOUT_STEPS = [
  { ms: 10 * 1000, label: '10 seconds' },
  { ms: 30 * 1000, label: '30 seconds' },
  { ms: 60 * 1000, label: '1 minute' },
  { ms: 10 * 60 * 1000, label: '10 minutes' },
  { ms: 30 * 60 * 1000, label: '30 minutes' },
];

const DEFAULT_CONFIG = {
  enabled: false,
  expiresAt: null,
  timeouts: true,
  whitelist: [],
  badWords: ['nigger', 'rape', 'childporn'],
  spamThreshold: 5,
  spamWindow: 3000,
  duplicateThreshold: 3,
  inviteRegex: /(discord\.(gg|com\/invite|io)\/[a-zA-Z0-9]+)/i,
};

const spamTracker = new Map();
const duplicateTracker = new Map();
const timeoutTracker = new Map();

function pruneTrackers() {
  const now = Date.now();
  for (const [key, timestamps] of spamTracker.entries()) {
    const active = timestamps.filter((ts) => now - ts < 60000);
    if (active.length === 0) spamTracker.delete(key);
    else spamTracker.set(key, active);
  }
  for (const [key, messages] of duplicateTracker.entries()) {
    const active = messages.filter((m) => now - m.time < DUPLICATE_WINDOW_MS);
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
  return { ...DEFAULT_CONFIG, ...(config[guildId] || {}) };
}

function setGuildConfig(guildId, guildConfig) {
  const config = loadConfig();
  config[guildId] = { ...DEFAULT_CONFIG, ...guildConfig };
  return saveConfig(config);
}

function isEnabled(guildId) {
  const guildConfig = getGuildConfig(guildId);
  if (!guildConfig.enabled) return false;
  if (guildConfig.expiresAt && Date.now() >= guildConfig.expiresAt) {
    guildConfig.enabled = false;
    guildConfig.expiresAt = null;
    setGuildConfig(guildId, guildConfig);
    return false;
  }
  return true;
}

function setEnabled(guildId, enabled, expiresAt = null) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.enabled = Boolean(enabled);
  guildConfig.expiresAt = enabled ? expiresAt : null;
  return setGuildConfig(guildId, guildConfig);
}

function toggleEnabled(guildId) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.enabled = !guildConfig.enabled;
  if (!guildConfig.enabled) guildConfig.expiresAt = null;
  setGuildConfig(guildId, guildConfig);
  return guildConfig.enabled;
}

function getTimeoutsSetting(guildId) {
  return getGuildConfig(guildId).timeouts;
}

function setTimeoutsSetting(guildId, timeouts) {
  const guildConfig = getGuildConfig(guildId);
  guildConfig.timeouts = Boolean(timeouts);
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
  guildConfig.whitelist = guildConfig.whitelist.filter((id) => id !== userId);
  setGuildConfig(guildId, guildConfig);
  return guildConfig.whitelist;
}

function isWhitelisted(guildId, userId) {
  return getWhitelist(guildId).includes(userId);
}

function checkSpam(message) {
  const guildConfig = getGuildConfig(message.guild.id);
  const key = `${message.guild.id}-${message.author.id}`;
  const now = Date.now();

  const existing = spamTracker.get(key) || [];
  const timestamps = existing.filter((ts) => now - ts < guildConfig.spamWindow);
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

  const recent = existing.filter((m) => m.content === content && now - m.time < DUPLICATE_WINDOW_MS);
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
  return guildConfig.badWords.some((word) => content.includes(word));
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
    const count = prev && now - prev.lastOffense < TIMEOUT_DECAY_MS ? prev.count + 1 : 1;
    timeoutTracker.set(key, { count, lastOffense: now });

    const step = TIMEOUT_STEPS[Math.min(count - 1, TIMEOUT_STEPS.length - 1)];
    await member.timeout(step.ms, String(reason || 'Automod violation'));

    // Reset burst trackers so one spam burst doesn't double-trigger back-to-back offenses
    spamTracker.delete(key);
    duplicateTracker.delete(key);

    const safeReason = String(reason || 'Automod violation');
    const avatarUrl = member.displayAvatarURL({ extension: 'png', size: 128 });
    const guildIcon = message.guild.iconURL({ extension: 'png', size: 128 });

    const chatEmbed = brandEmbed(
      new EmbedBuilder()
        .setColor(ERROR_COLOR)
        .setAuthor({ name: `${message.author.username} timed out`, iconURL: avatarUrl })
        .setDescription(`> <@${message.author.id}> has been muted for **${step.label}**.`)
        .addFields(
          { name: 'Duration', value: step.label, inline: true },
          { name: 'Offense', value: `#${count}`, inline: true },
          { name: 'Reason', value: safeReason, inline: false }
        ),
      message.client
    );

    const dmEmbed = brandEmbed(
      new EmbedBuilder()
        .setColor(ERROR_COLOR)
        .setAuthor({ name: message.guild.name, iconURL: guildIcon || undefined })
        .setDescription(`> You have been muted in **${message.guild.name}** for **${step.label}**.`)
        .addFields(
          { name: 'Duration', value: step.label, inline: true },
          { name: 'Offense', value: `#${count}`, inline: true },
          { name: 'Reason', value: safeReason, inline: false }
        ),
      message.client
    );

    await Promise.all([
      message.channel.send({ embeds: [chatEmbed] }).catch(() => {}),
      message.author.send({ embeds: [dmEmbed] }).catch(() => {}),
    ]);

    return true;
  } catch (error) {
    console.error('Automod timeout error:', error);
    return false;
  }
}

function parseDuration(str) {
  const match = str.match(/^(\d+)([smhd])$/);
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * multipliers[unit];
}

module.exports = {
  name: 'automod',
  aliases: ['am'],
  description: 'Configure automod settings',
  permissions: 'ManageGuild',
  loadConfig,
  saveConfig,
  getGuildConfig,
  setGuildConfig,
  isEnabled,
  setEnabled,
  toggleEnabled,
  getTimeoutsSetting,
  setTimeoutsSetting,
  getWhitelist,
  addToWhitelist,
  removeFromWhitelist,
  isWhitelisted,
  checkSpam,
  checkDuplicate,
  checkInvites,
  checkBadWords,
  applyTimeout,
  pruneTrackers,
  async execute(message, args, client) {
    if (!message.guild) {
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✗ **Guild Only**\n> This command can only be used in a server.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (!hasPermission(message, 'ManageGuild')) {
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Server permission to use this command.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (args[0] && (args[0].toLowerCase() === 'automod' || args[0].toLowerCase() === 'am')) {
      args = args.slice(1);
    }

    const subcommand = args[0]?.toLowerCase();
    const guildId = message.guild.id;

    const durationMs = subcommand ? parseDuration(subcommand) : null;
    if (durationMs) {
      setEnabled(guildId, true, Date.now() + durationMs);
      return sendAction(message, `Automod enabled for **${subcommand}**`);
    }

    switch (subcommand) {
      case 'on':
      case 'enable': {
        setEnabled(guildId, true, null);
        return sendAction(message, 'Automod **enabled**');
      }

      case 'off':
      case 'disable': {
        setEnabled(guildId, false, null);
        return sendAction(message, 'Automod **disabled**');
      }

      case 'toggle': {
        const enabled = toggleEnabled(guildId);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ✓ **Automod ${enabled ? 'Enabled' : 'Disabled'}**`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      case 'timeouts': {
        const setting = args[1]?.toLowerCase();
        if (setting === 'on' || setting === 'enable' || setting === 'true') {
          setTimeoutsSetting(guildId, true);
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription('> ✓ **Automod Timeouts Enabled**')
            .setColor(BLURPLE);
          return message.reply({ embeds: [embed] }).catch(() => {});
        } else if (setting === 'off' || setting === 'disable' || setting === 'false') {
          setTimeoutsSetting(guildId, false);
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription('> ✓ **Automod Timeouts Disabled**')
            .setColor(BLURPLE);
          return message.reply({ embeds: [embed] }).catch(() => {});
        } else {
          const current = getTimeoutsSetting(guildId);
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription(`> **Automod Timeouts:** ${current ? 'Enabled' : 'Disabled'}\n> Usage: \`automod timeouts <on|off>\``)
            .setColor(BLURPLE);
          return message.reply({ embeds: [embed] }).catch(() => {});
        }
      }

      case 'whitelist':
      case 'wl': {
        const action = args[1]?.toLowerCase();
        const target = args[2] ? await resolveUser(client, message.guild, args[2]) : null;

        if (!target) {
          const whitelist = getWhitelist(guildId);
          if (whitelist.length === 0) {
            const embed = brandEmbed(new EmbedBuilder(), client)
              .setDescription('> Automod whitelist is empty.')
              .setColor(BLURPLE);
            return message.reply({ embeds: [embed] }).catch(() => {});
          }
          const users = await Promise.all(whitelist.map((id) => client.users.fetch(id).catch(() => ({ id, tag: 'Unknown User' }))));
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription(`> **Automod Whitelist:**\n${users.map((u) => `<@${u.id}> (${u.tag})`).join('\n')}`)
            .setColor(BLURPLE);
          return message.reply({ embeds: [embed] }).catch(() => {});
        }

        if (action === 'add') {
          addToWhitelist(guildId, target.id);
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription(`> ✓ **Added to Whitelist**\n> Added **${target.tag}** to the automod whitelist.`)
            .setColor(BLURPLE);
          return message.reply({ embeds: [embed] }).catch(() => {});
        } else if (action === 'remove' || action === 'delete' || action === 'rm') {
          removeFromWhitelist(guildId, target.id);
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription(`> ✓ **Removed from Whitelist**\n> Removed **${target.tag}** from the automod whitelist.`)
            .setColor(BLURPLE);
          return message.reply({ embeds: [embed] }).catch(() => {});
        } else {
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setDescription('> ✗ **Invalid Usage**\n> Usage: `automod whitelist <add|remove> <@user>`')
            .setColor(ERROR_COLOR);
          return message.reply({ embeds: [embed] }).catch(() => {});
        }
      }

      case 'status':
      case 'config': {
        const config = getGuildConfig(guildId);
        const whitelist = config.whitelist.length > 0
          ? (await Promise.all(config.whitelist.map((id) => client.users.fetch(id).catch(() => ({ id, tag: 'Unknown' }))))).map((u) => `<@${u.id}>`).join(', ')
          : 'None';

        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription('> **Automod Configuration**')
          .setColor(BLURPLE)
          .addFields(
            { name: 'Status', value: config.enabled ? 'Enabled' : 'Disabled', inline: true },
            { name: 'Timeouts', value: config.timeouts ? 'Enabled' : 'Disabled', inline: true },
            { name: 'Spam Threshold', value: `${config.spamThreshold} messages in ${config.spamWindow}ms`, inline: true },
            { name: 'Duplicate Threshold', value: `${config.duplicateThreshold} identical messages`, inline: true },
            { name: 'Whitelist', value: whitelist, inline: false }
          );
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      default: {
        const config = getGuildConfig(guildId);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> **Automod Commands**\n> Current status: **${config.enabled ? 'Enabled' : 'Disabled'}**`)
          .setColor(BLURPLE)
          .addFields(
            { name: '`automod <duration>`', value: 'Enable for a duration (e.g. `5m`)', inline: true },
            { name: '`automod on/off`', value: 'Enable or disable automod', inline: true },
            { name: '`automod toggle`', value: 'Toggle automod on/off', inline: true },
            { name: '`automod timeouts <on|off>`', value: 'Enable/disable escalating timeouts', inline: true },
            { name: '`automod whitelist <add|remove> <@user>`', value: 'Manage whitelist', inline: true },
            { name: '`automod status`', value: 'View current configuration', inline: true }
          );
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
    }
  },
};