const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const DARK_GRAY = 0xED4245;
const BLURPLE = 0x5865f2;

module.exports = {
  name: 'play',
  aliases: ['p'],
  description: 'Play audio from YouTube (placeholder)',
  async execute(message, args, client) {
    const query = args.join(' ');
    if (!query) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Invalid Usage**\n> Usage: `play <song name or URL>`')
        .setColor(DARK_GRAY);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (!message.member.voice.channel) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not in Voice**\n> You need to be in a voice channel.')
        .setColor(DARK_GRAY);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription(`> ◷ **Queued**\n> ${query}`)
      .setColor(BLURPLE)
      .setFooter({ text: 'Music playback requires a Lavalink node or similar audio source' });
    
    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};