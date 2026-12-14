const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const DARK_GRAY = 0xED4245;
const BLURPLE = 0x5865f2;

module.exports = {
  name: 'gif',
  aliases: ['giphy'],
  description: 'Search for GIFs (placeholder)',
  async execute(message, args, client) {
    const query = args.join(' ');
    if (!query) {
    const embed = new EmbedBuilder()
      .setDescription('> ✗ **Invalid Usage**\n> Usage: `gif <search term>`')
      .setColor(DARK_GRAY);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription(`> ⌕ **GIF Search**\n> Searching for: ${query}`)
      .setColor(BLURPLE)
      .setFooter({ text: 'GIF search requires Giphy/Tenor API integration' });
    
    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};