const { EmbedBuilder } = require('discord.js');
const { isOwner } = require('../utils/checkPerms.js');

const ERROR_COLOR = 0xED4245;
const BLURPLE = 0x5865f2;

function errorEmbed(message, description) {
  const embed = new EmbedBuilder()
    .setDescription(description)
    .setColor(ERROR_COLOR);
  return message.reply({ embeds: [embed] }).catch(() => {});
}

module.exports = {
  name: 'vconsole',
  aliases: [],
  description: 'Owner-only debug console that DMs output to you',
  usage: 'vconsole <message>',
  async execute(message, args, client) {
    if (!isOwner(message.author.id)) {
      return errorEmbed(message, '✕ **Access Denied**\n> This feature is not reachable to mere mortals.');
    }

    const text = args.join(' ');
    if (!text) {
      return errorEmbed(message, '> ✗ **Invalid Usage**\n> Usage: `vconsole <message>`');
    }

    try {
      await message.author.send(`**◈ Debug Console**\n\`\`\`\n${text}\n\`\`\``);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **Debug Sent**\n> Debug output delivered to your DMs.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    } catch (error) {
      console.error('vconsole error:', error);
      return errorEmbed(message, '> ✗ **Action Failed**\n> Could not send the debug DM.');
    }
  }
};