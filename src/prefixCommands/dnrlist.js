const { readJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const DNR_PATH = './data/dnr.json';

module.exports = {
  name: 'dnrlist',
  aliases: [],
  description: 'List all users on the Do Not Reply list',
  async execute(message, args, client) {
    if (!message.guild) return;

    const data = readJSON(DNR_PATH, {});
    const guildDNR = data[message.guild.id];
    const entries = guildDNR ? Object.entries(guildDNR) : [];

    if (entries.length === 0) {
      const embed = new EmbedBuilder()
        .setTitle('⛨ Do Not Reply List')
        .setDescription('> No users are currently on DNR in this server.')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const shown = entries.slice(0, 20);
    const lines = [];
    for (const [userId, entry] of shown) {
      const user = client.users.cache.get(userId) || await client.users.fetch(userId).catch(() => null);
      const name = user ? `**${user.tag}**` : `\`${userId}\``;
      const addedBy = entry.addedBy ? `<@${entry.addedBy}>` : 'Unknown';
      lines.push(`• ${name} — ${entry.reason || 'No reason'} (Target: ${addedBy})`);
    }

    const embed = new EmbedBuilder()
      .setTitle(`⛨ Do Not Reply List (${entries.length})`)
      .setDescription(lines.join('\n').slice(0, 4000))
      .setColor(COLORS.blurple)
      .setFooter({ text: entries.length > 20 ? `Showing first 20 of ${entries.length}` : `${entries.length} active` });
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};
