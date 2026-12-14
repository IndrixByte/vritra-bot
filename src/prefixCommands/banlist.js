const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'banlist',
  aliases: ['bans'],
  description: 'List banned users in this server',
  usage: 'banlist',
  permissions: 'BanMembers',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'BanMembers')) {
      return sendError(message, 'Missing Permission', 'You need Ban Members permission.');
    }

    try {
      const bans = await message.guild.bans.fetch();
      if (bans.size === 0) {
        const embed = new EmbedBuilder()
          .setDescription('> ✓ **No Bans**\n> There are no banned users in this server.')
          .setColor(COLORS.blurple);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      const shown = [...bans.values()].slice(0, 20);
      const lines = shown.map(b => `• **${b.user.tag}** (\`${b.user.id}\`) — ${b.reason || 'No reason'}`);
      const embed = new EmbedBuilder()
        .setTitle(`Ban List (${bans.size})`)
        .setDescription(lines.join('\n').slice(0, 4000))
        .setColor(COLORS.blurple)
        .setFooter({ text: bans.size > 20 ? `Showing first 20 of ${bans.size}` : `${bans.size} total` });
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    } catch (error) {
      console.error('Banlist error:', error);
      return sendError(message, 'Action Failed', 'Could not fetch the ban list.');
    }
  }
};