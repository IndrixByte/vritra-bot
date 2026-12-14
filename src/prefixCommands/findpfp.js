const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const DARK_GRAY = 0xED4245;
const BLURPLE = 0x5865f2;

module.exports = {
  name: 'findpfp',
  aliases: ['pfpfind', 'avatarsearch'],
  description: 'Search for profile pictures (placeholder)',
  async execute(message, args, client) {
    const query = args.join(' ');
    if (!query) {
    const embed = new EmbedBuilder()
      .setDescription('> ✗ **Invalid Usage**\n> Usage: `findpfp <search term>`')
      .setColor(DARK_GRAY);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription(`> ⌕ **PFP Search**\n> Searching for: ${query}`)
      .setColor(BLURPLE)
      .setFooter({ text: 'PFP search requires an image search API integration' });
    
    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};