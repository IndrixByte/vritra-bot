const { EmbedBuilder } = require('discord.js');
const activityService = require('../services/activityService');
const { resolveUser, resolveMember } = require('../utils/resolve.js');

const DARK_CARD = 0x2B2D31;

module.exports = {
  name: 'message',
  aliases: ['msgs'],
  description: 'Show a user\'s tracked message count and rank',
  async execute(message, args, client) {
    const input = args.join(' ').trim();
    let user = null;

    if (input) {
      user = await resolveUser(client, message.guild, input);
    }

    if (!user) {
      user = message.author;
    }

    const count = activityService.getMessages(message.guild.id, user.id);
    const rank = activityService.getMessageRank(message.guild.id, user.id);

    const embed = new EmbedBuilder()
      .setColor(DARK_CARD)
      .setDescription(`💬 <@${user.id}>: **${count.toLocaleString()}** messages · Rank **#${rank}**`)
      .setFooter({ text: `Requested by ${message.author.tag}`, iconURL: message.author.displayAvatarURL({ size: 16 }) });

    return message.reply({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
  }
};