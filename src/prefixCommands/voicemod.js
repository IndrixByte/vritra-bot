const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const { resolveMember } = require('../utils/resolve.js');

module.exports = {
  name: 'voicemod',
  aliases: ['vmod'],
  description: 'Moderate a user in a voice channel (mute, unmute, deafen, undeafen, kick)',
  usage: 'voicemod <mute|unmute|deafen|undeafen|kick> <@user>',
  permissions: 'MuteMembers',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'MuteMembers') && !hasPermission(message, 'MoveMembers')) {
      return sendError(message, 'Missing Permission', 'You need Mute Members or Move Members permission.');
    }

    const action = args[0]?.toLowerCase();
    const member = await resolveMember(message.guild, args[1]);
    if (!action || !member || !['mute', 'unmute', 'deafen', 'undeafen', 'kick'].includes(action)) {
      return sendError(message, 'Invalid Usage', 'Usage: `voicemod <mute|unmute|deafen|undeafen|kick> <@user>`');
    }
    const user = member.user;

    if (!member.voice?.channel) {
      return sendError(message, 'Not in Voice', 'That user is not connected to a voice channel.');
    }

    try {
      if (action === 'mute') await member.voice.setMute(true, `VoiceMod by ${message.author.tag}`);
      else if (action === 'unmute') await member.voice.setMute(false, `VoiceMod by ${message.author.tag}`);
      else if (action === 'deafen') await member.voice.setDeaf(true, `VoiceMod by ${message.author.tag}`);
      else if (action === 'undeafen') await member.voice.setDeaf(false, `VoiceMod by ${message.author.tag}`);
      else if (action === 'kick') await member.voice.disconnect(`VoiceMod by ${message.author.tag}`);

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Voice Mod**\n> Applied **${action}** to ${user.tag}.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    } catch (error) {
      console.error('Voicemod error:', error);
      return sendError(message, 'Action Failed', 'Could not apply voice moderation action.');
    }
  }
};
