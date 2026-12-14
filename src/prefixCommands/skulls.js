const { getUserSkulls, getGuildSkullLeaderboard } = require('../utils/skullboard.js');
const { EmbedBuilder } = require('discord.js');
const { sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');

const BLURPLE = 0x5865f2;

module.exports = {
  name: 'skulls',
  aliases: ['skull'],
  description: 'Check skull count for a user or show leaderboard',
  async execute(message, args, client) {
    const guildId = message.guild.id;

    if (!args[0] || args[0] === 'me' || args[0] === 'leaderboard' || args[0] === 'top') {
      const leaderboard = getGuildSkullLeaderboard(guildId, 10);
      if (leaderboard.length === 0) {
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription('> No skulls recorded yet.')
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      const entries = await Promise.all(leaderboard.map(async (entry, index) => {
        const user = await client.users.fetch(entry.userId).catch(() => ({ id: entry.userId, tag: 'Unknown User' }));
        return `\`${index + 1}.\` ${user.tag} - **${entry.count}** skulls`;
      }));

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> **⊟ Skullboard Leaderboard**\n${entries.join('\n')}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const target = await resolveUser(client, message.guild, args.join(' '));
    if (!target) {
      return sendError(message, 'User Not Found', 'Could not resolve that user.');
    }

    const skulls = getUserSkulls(guildId, target.id);
    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription(`> **⊟ ${target.tag}'s Skulls**`)
      .setColor(BLURPLE)
      .addFields(
        { name: 'Total Skulls', value: skulls.count.toString(), inline: true },
        { name: 'Skulled Messages', value: skulls.messages.length.toString(), inline: true }
      )
      .setThumbnail(target.displayAvatarURL({ dynamic: true, size: 64 }));

    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};