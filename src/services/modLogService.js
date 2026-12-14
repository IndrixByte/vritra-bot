const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed } = require('../utils/ui.js');

const MODLOG_PATH = './data/modlog.json';

function getConfig() {
  return readJSON(MODLOG_PATH, {});
}

function saveConfig(config) {
  writeJSON(MODLOG_PATH, config);
}

function getChannelId(guildId) {
  const config = getConfig();
  return config[guildId] || null;
}

function setChannelId(guildId, channelId) {
  const config = getConfig();
  config[guildId] = channelId;
  saveConfig(config);
}

function removeChannelId(guildId) {
  const config = getConfig();
  delete config[guildId];
  saveConfig(config);
}

function formatTarget(target) {
  if (!target) return 'Unknown';
  if (typeof target === 'string') return `User (\`${target}\`)`;
  return `${target.tag} (\`${target.id}\`)`;
}

async function logModAction(guild, { action, target, moderator, reason, color }) {
  try {
    if (!guild) return false;

    const channelId = getChannelId(guild.id);
    if (!channelId) return false;

    const channel = guild.channels.cache.get(channelId);
    if (!channel || !channel.isTextBased()) return false;

    const permissions = channel.permissionsFor(guild.members.me);
    if (!permissions || !permissions.has('SendMessages')) return false;

    const embed = brandEmbed(new EmbedBuilder(), guild.client)
      .setTitle(`🪵 ${action}`)
      .setColor(color || COLORS.darkGray)
      .addFields(
        { name: 'Target', value: formatTarget(target), inline: true },
        { name: 'Moderator', value: formatTarget(moderator), inline: true },
        { name: 'Reason', value: reason || 'No reason provided', inline: false }
      )
      .setTimestamp();

    await channel.send({ embeds: [embed] }).catch(() => {});
    return true;
  } catch (error) {
    return false;
  }
}

module.exports = {
  getChannelId,
  setChannelId,
  removeChannelId,
  logModAction
};
