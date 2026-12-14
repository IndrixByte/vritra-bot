const { hasPermission } = require('../utils/checkPerms.js');
const { EmbedBuilder } = require('discord.js');
const { sendError, brandEmbed } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

const BLURPLE = 0x5865f2;
const VC_CONFIG_PATH = './data/vc_config.json';

function errorEmbed(message, description) {
  return sendError(message, 'Error', description.replace(/^> ✗\s*/, ''));
}

function getVoiceChannel(message) {
  const mentioned = message.mentions.channels.first();
  if (mentioned && mentioned.isVoiceBased()) return mentioned;
  if (message.member && message.member.voice && message.member.voice.channel) return message.member.voice.channel;
  return null;
}

module.exports = {
  name: 'vc',
  aliases: [],
  description: 'Manage voice channel permissions',
  usage: 'vc <lock|unlock|kick|mute|unmute> [@user]',
  permissions: 'ManageChannels',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageChannels')) {
      return errorEmbed(message, '> ✗ **Missing Permission**\n> You need Manage Channels permission.');
    }

    const subCommand = args[0] ? args[0].toLowerCase() : null;
    if (!['lock', 'unlock', 'kick', 'mute', 'unmute'].includes(subCommand)) {
      return errorEmbed(message, '> ✗ **Invalid Usage**\n> Usage: `vc <lock|unlock|kick|mute|unmute> [@user]`');
    }

    const channel = getVoiceChannel(message);
    if (!channel) {
      return errorEmbed(message, '> ✗ **Action Failed**\n> No voice channel found. Join one or mention a voice channel.');
    }

    try {
      if (subCommand === 'lock') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          Connect: false,
          Speak: false
        }, { reason: `VC locked by ${message.author.tag}` });
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ⛫ **Voice Channel Locked**\n> ${channel}`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      if (subCommand === 'unlock') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          Connect: null,
          Speak: null
        }, { reason: `VC unlocked by ${message.author.tag}` });
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ⛫ **Voice Channel Unlocked**\n> ${channel}`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      const member = await resolveMember(message.guild, args[1]);
      if (!member) {
        return sendError(message, 'Invalid Usage', 'Mention a user to kick, mute, or unmute.');
      }
      const user = member.user;
      if (!member.voice.channel) {
        return sendError(message, 'Action Failed', 'That user is not in a voice channel.');
      }

      if (subCommand === 'kick') {
        await member.voice.disconnect(`VC kick by ${message.author.tag}`);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ⊟ **Voice Kick**\n> ${user.tag} disconnected from ${member.voice.channel}`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      if (subCommand === 'mute') {
        await member.voice.setMuted(true, `VC mute by ${message.author.tag}`);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ⌵ **Voice Mute**\n> ${user.tag} is now server-muted.`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      if (subCommand === 'unmute') {
        await member.voice.setMuted(false, `VC unmute by ${message.author.tag}`);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ◈ **Voice Unmute**\n> ${user.tag} is no longer server-muted.`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
    } catch (error) {
      console.error('VC error:', error);
      return errorEmbed(message, '> ✗ **Action Failed**\n> I could not complete the voice action.');
    }
  }
};
