const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS } = require('../utils/ui.js');

const ANTINUKE_PATH = './data/antinuke.json';
const ACTIONS = ['channelDelete', 'roleDelete', 'banAdd', 'kickAdd'];
const DEFAULT_THRESHOLD = 3;
const DEFAULT_WINDOW_MS = 10000;
const DEFAULT_ACTION = 'strip'; // 'strip' | 'kick' | 'ban'

const actionTracker = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [key, actions] of actionTracker.entries()) {
    const active = actions.filter(a => now - a.timestamp <= 60000);
    if (active.length === 0) actionTracker.delete(key);
    else actionTracker.set(key, active);
  }
}, 5 * 60 * 1000).unref();

function getAntinukeData() {
  const data = readJSON(ANTINUKE_PATH, {});
  return {
    enabled: data.enabled || {},
    whitelist: data.whitelist || {},
    configs: data.configs || {}
  };
}

function saveAntinukeData(data) {
  writeJSON(ANTINUKE_PATH, data);
}

function getGuildConfig(guildId) {
  const data = getAntinukeData();
  const cfg = data.configs[guildId] || {};
  return {
    enabled: !!data.enabled[guildId],
    threshold: cfg.threshold ?? DEFAULT_THRESHOLD,
    window: cfg.window ?? DEFAULT_WINDOW_MS,
    action: cfg.action || DEFAULT_ACTION,
    modLogChannel: cfg.modLogChannel || null,
    whitelist: data.whitelist[guildId] || []
  };
}

function setGuildConfig(guildId, guildConfig) {
  const data = getAntinukeData();
  if (typeof guildConfig.enabled === 'boolean') {
    data.enabled[guildId] = guildConfig.enabled;
  }
  data.configs[guildId] = {
    threshold: guildConfig.threshold ?? DEFAULT_THRESHOLD,
    window: guildConfig.window ?? DEFAULT_WINDOW_MS,
    action: guildConfig.action || DEFAULT_ACTION,
    modLogChannel: guildConfig.modLogChannel || null
  };
  saveAntinukeData(data);
  return getGuildConfig(guildId);
}

function getStatus(guildId) {
  return getGuildConfig(guildId);
}

function isEnabled(guildId) {
  return !!getAntinukeData().enabled[guildId];
}

function setEnabled(guildId, enabled) {
  const data = getAntinukeData();
  data.enabled[guildId] = !!enabled;
  saveAntinukeData(data);
}

function isWhitelisted(guildId, userId) {
  const data = getAntinukeData();
  return !!data.whitelist[guildId]?.includes(userId);
}

function getWhitelist(guildId) {
  return getAntinukeData().whitelist[guildId] || [];
}

function addToWhitelist(guildId, userId) {
  const data = getAntinukeData();
  if (!data.whitelist[guildId]) data.whitelist[guildId] = [];
  if (!data.whitelist[guildId].includes(userId)) {
    data.whitelist[guildId].push(userId);
    saveAntinukeData(data);
  }
  return data.whitelist[guildId];
}

function removeFromWhitelist(guildId, userId) {
  const data = getAntinukeData();
  if (data.whitelist[guildId]) {
    data.whitelist[guildId] = data.whitelist[guildId].filter(id => id !== userId);
    saveAntinukeData(data);
  }
  return data.whitelist[guildId] || [];
}

function setModLogChannel(guildId, channelId) {
  const cfg = getGuildConfig(guildId);
  cfg.modLogChannel = channelId;
  return setGuildConfig(guildId, cfg);
}

function setAction(guildId, action) {
  const cfg = getGuildConfig(guildId);
  cfg.action = action;
  return setGuildConfig(guildId, cfg);
}

function handleAction(guildId, userId, actionType) {
  if (!ACTIONS.includes(actionType)) return false;
  const cfg = getGuildConfig(guildId);
  if (!cfg.enabled) return false;
  if (cfg.whitelist.includes(userId)) return false;

  const key = `${guildId}:${userId}`;
  const now = Date.now();

  const actions = actionTracker.get(key) || [];
  actions.push({ type: actionType, timestamp: now });

  const recentActions = actions.filter(a => now - a.timestamp <= cfg.window);
  actionTracker.set(key, recentActions);

  if (recentActions.length >= cfg.threshold) {
    actionTracker.delete(key);
    return true;
  }

  return false;
}

async function triggerAntinuke(guild, executor, client) {
  try {
    if (executor.id === guild.ownerId) return false;

    const cfg = getGuildConfig(guild.id);
    const member = await guild.members.fetch(executor.id).catch(() => null);
    let outcome = 'No action taken (user left)';

    if (member) {
      const reason = `Antinuke triggered: ${cfg.threshold} destructive actions within ${cfg.window / 1000}s`;
      if (cfg.action === 'ban' && member.bannable) {
        await member.ban({ reason }).catch(() => {});
        outcome = 'Banned user';
      } else if (cfg.action === 'kick' && member.kickable) {
        await member.kick(reason).catch(() => {});
        outcome = 'Kicked user';
      } else {
        const botHighest = guild.members.me?.roles.highest.position ?? 0;
        const rolesToRemove = member.roles.cache
          .filter(r => r.id !== guild.id && !r.managed && r.position < botHighest)
          .map(r => r.id);

        if (rolesToRemove.length > 0 && member.manageable) {
          await member.roles.remove(rolesToRemove, reason).catch(() => {});
          outcome = `Stripped ${rolesToRemove.length} role(s)`;
        } else if (member.kickable) {
          await member.kick(reason).catch(() => {});
          outcome = 'Kicked user (role strip fallback)';
        } else {
          outcome = 'Failed (higher role hierarchy)';
        }
      }
    }

    let logChannel = cfg.modLogChannel ? guild.channels.cache.get(cfg.modLogChannel) : null;
    if (!logChannel) {
      logChannel = guild.channels.cache.find(c =>
        c.name === 'mod-log' || c.name === 'audit-log' || c.name === 'logs' || c.name === 'modlogs'
      );
    }

    const embed = new EmbedBuilder()
      .setTitle('⚠︎ Antinuke Triggered')
      .setColor(COLORS.deepRed)
      .addFields(
        { name: 'Server', value: guild.name, inline: true },
        { name: 'Executor', value: `${executor.tag} (${executor.id})`, inline: true },
        { name: 'Action', value: outcome, inline: true },
        { name: 'Rule', value: `${cfg.threshold} actions in ${cfg.window / 1000}s`, inline: false }
      )
      .setTimestamp()
      .setFooter({ text: 'Antinuke System' });

    if (logChannel) {
      await logChannel.send({ embeds: [embed] }).catch(() => {});
    }

    const owner = await guild.fetchOwner().catch(() => null);
    if (owner) {
      await owner.send({ embeds: [embed] }).catch(() => {});
    }

    return true;
  } catch (error) {
    console.error('Antinuke trigger error:', error);
    return false;
  }
}

module.exports = {
  getGuildConfig,
  setGuildConfig,
  getStatus,
  isEnabled,
  isWhitelisted,
  addToWhitelist,
  removeFromWhitelist,
  setEnabled,
  setModLogChannel,
  setAction,
  getWhitelist,
  handleAction,
  triggerAntinuke
};