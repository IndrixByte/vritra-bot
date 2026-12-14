const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const modLogService = require('../services/modLogService.js');

module.exports = {
  name: 'modlog',
  aliases: [],
  description: 'Configure the moderation log channel',
  async execute(message, args, client) {
    if (!message.guild) return sendError(message, 'Guild Only', 'This command can only be used in a server.');
    if (!message.member.permissions.has('Administrator')) {
      return sendError(message, 'Permission Denied', 'You need Administrator permission to use this command.');
    }

    const sub = (args[0] || 'show').toLowerCase();

    if (sub === 'set') {
      const target = args.slice(1).join(' ').trim();
      if (!target) return sendError(message, 'Invalid Usage', 'Usage: `modlog set <#channel|name|id>`');
      const channel = message.mentions.channels.first()
        || message.guild.channels.cache.find(c => c.name === target || c.id === target);
      if (!channel || !channel.isTextBased()) {
        return sendError(message, 'Invalid Channel', 'Could not find a text channel.');
      }
      modLogService.setChannelId(message.guild.id, channel.id);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> Modlog channel set to ${channel}.`).setColor(COLORS.gold), client)] });
    }

    if (sub === 'off') {
      modLogService.removeChannelId(message.guild.id);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> Modlog disabled.').setColor(COLORS.darkGray), client)] });
    }

    const channelId = modLogService.getChannelId(message.guild.id);
    const channel = channelId ? message.guild.channels.cache.get(channelId) : null;
    const desc = channel ? `> Current modlog channel: ${channel}` : '> No modlog channel configured.';
    return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(desc).setColor(COLORS.darkGray), client)] });
  }
};
