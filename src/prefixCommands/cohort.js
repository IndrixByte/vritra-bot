const { brandEmbed, COLORS } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'cohort',
  aliases: ['joins'],
  description: 'Show member join cohorts (last 24h, 7d, 30d)',
  usage: 'cohort',
  async execute(message, args, client) {
    if (!message.guild) return;

    const now = Date.now();
    const members = [...message.guild.members.cache.values()];
    const day = 24 * 60 * 60 * 1000;

    const last24h = members.filter(m => m.joinedTimestamp && now - m.joinedTimestamp <= day).length;
    const last7d = members.filter(m => m.joinedTimestamp && now - m.joinedTimestamp <= 7 * day).length;
    const last30d = members.filter(m => m.joinedTimestamp && now - m.joinedTimestamp <= 30 * day).length;

    const newest = members
      .filter(m => m.joinedTimestamp)
      .sort((a, b) => b.joinedTimestamp - a.joinedTimestamp)
      .slice(0, 5)
      .map(m => `• ${m.user.tag} (<t:${Math.floor(m.joinedTimestamp / 1000)}:R>)`);

    const embed = new EmbedBuilder()
      .setTitle(`Member Cohorts — ${message.guild.name}`)
      .setColor(COLORS.blurple)
      .addFields(
        { name: 'Last 24h', value: `${last24h}`, inline: true },
        { name: 'Last 7d', value: `${last7d}`, inline: true },
        { name: 'Last 30d', value: `${last30d}`, inline: true },
        { name: 'Newest Cached Members', value: newest.join('\n') || 'None', inline: false }
      );
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};