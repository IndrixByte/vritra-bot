const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'report',
  aliases: [],
  description: 'Report a user or message to moderators',
  usage: 'report <@user|id> <reason>',
  async execute(message, args, client) {
    if (!message.guild) return;

    const target = await resolveUser(client, message.guild, args[0]);
    const reason = target ? args.slice(1).join(' ') : args.join(' ');

    if (!reason) {
      return sendError(message, 'Invalid Usage', 'Usage: `report [@user|id] <reason>`');
    }

    const logChannel = message.guild.channels.cache.find(
      c => c.isTextBased() && ['reports', 'mod-log', 'mod-logs', 'audit-log'].includes(c.name)
    );
    if (!logChannel) {
      return sendError(message, 'No Report Channel', 'No `reports` or `mod-log` channel found.');
    }

    const embed = new EmbedBuilder()
      .setTitle('⚠︎ User Report')
      .setColor(COLORS.deepRed)
      .addFields(
        { name: 'Reporter', value: `${message.author.tag} (${message.author.id})`, inline: true },
        { name: 'Target', value: target ? `${target.tag} (${target.id})` : 'Unspecified', inline: true },
        { name: 'Channel', value: `${message.channel}`, inline: true },
        { name: 'Reason', value: reason.slice(0, 1024), inline: false }
      )
      .setTimestamp();

    await logChannel.send({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    const ack = new EmbedBuilder()
      .setDescription('> ✓ **Report Submitted**\n> Moderators have been notified.')
      .setColor(COLORS.blurple);
    return message.reply({ embeds: [brandEmbed(ack, client)] }).catch(() => {});
  }
};