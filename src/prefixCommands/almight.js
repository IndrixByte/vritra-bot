const { isOwner } = require('../utils/checkPerms.js');
const { readJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder, version: DJSVersion } = require('discord.js');

const CONFIG_FILES = [
  './data/absolutes.json',
  './data/disabled.json',
  './data/dm_config.json',
  './data/ban_config.json',
  './data/jail_config.json',
  './data/dnr.json',
  './data/protected.json'
];

function countEntries(data) {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object') return Object.keys(data).length;
  return 0;
}

function formatUptime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
}

module.exports = {
  name: 'almight',
  aliases: [],
  description: 'Owner-only omniscient bot and configuration overview',
  usage: 'almight',
  permissions: 'Bot Owner',
  async execute(message, args, client) {
    if (!isOwner(message.author.id)) {
      return sendError(message, 'Access Denied', 'This feature is not reachable to mere mortals.');
    }

    const memory = process.memoryUsage();
    const guilds = client.guilds.cache.size;
    const cachedMembers = client.guilds.cache.reduce((acc, g) => acc + g.memberCount, 0);
    const configFields = CONFIG_FILES.map(path => {
      const data = readJSON(path, {});
      return { name: path.replace('./data/', ''), value: `${countEntries(data)}`, inline: true };
    });

    const embed = new EmbedBuilder()
      .setTitle('⛨ Almight — Omniscient Overview')
      .setColor(COLORS.blurple)
      .setThumbnail(client.user.displayAvatarURL({ dynamic: true, size: 128 }))
      .addFields(
        { name: 'Bot', value: `${client.user.tag} (\`${client.user.id}\`)`, inline: false },
        { name: 'Guilds', value: `${guilds}`, inline: true },
        { name: 'Cached Members', value: `${cachedMembers}`, inline: true },
        { name: 'WebSocket', value: `${client.ws.ping}ms`, inline: true },
        { name: 'Uptime', value: formatUptime(client.uptime || 0), inline: true },
        { name: 'Memory (RSS)', value: `${(memory.rss / 1024 / 1024).toFixed(1)} MB`, inline: true },
        { name: 'discord.js', value: `v${DJSVersion}`, inline: true },
        { name: 'Node', value: process.version, inline: true },
        { name: 'Config Entries', value: configFields.map(f => `\`${f.name}\`: ${f.value}`).join('\n') || 'None', inline: false }
      )
      .setFooter({ text: `Requested by ${message.author.tag}` })
      .setTimestamp();

    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};