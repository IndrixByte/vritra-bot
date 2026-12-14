const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'apply',
  aliases: [],
  description: 'Submit an application to the server staff',
  usage: 'apply <message>',
  async execute(message, args, client) {
    if (!message.guild) return;

    const pitch = args.join(' ').trim();
    if (!pitch) {
      return sendError(message, 'Invalid Usage', 'Usage: `apply <why you want to apply>`');
    }

    const appChannel = message.guild.channels.cache.find(
      c => c.isTextBased() && ['applications', 'staff-apps', 'mod-log', 'mod-logs'].includes(c.name)
    );
    if (!appChannel) {
      return sendError(message, 'Not Configured', 'No `applications` or `mod-log` channel found.');
    }

    const embed = new EmbedBuilder()
      .setTitle('◈ New Application')
      .setColor(COLORS.blurple)
      .setThumbnail(message.author.displayAvatarURL({ dynamic: true, size: 64 }))
      .addFields(
        { name: 'Applicant', value: `${message.author.tag} (${message.author.id})`, inline: true },
        { name: 'Application', value: pitch.slice(0, 1024), inline: false }
      )
      .setTimestamp();

    await appChannel.send({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    const ack = new EmbedBuilder()
      .setDescription('> ✓ **Application Submitted**\n> Your application has been sent to staff.')
      .setColor(COLORS.blurple);
    return message.reply({ embeds: [brandEmbed(ack, client)] }).catch(() => {});
  }
};