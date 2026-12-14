const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const DARK_GRAY = 0xED4245;
const BLURPLE = 0x5865f2;

module.exports = {
  name: 'imagefilter',
  aliases: ['imgfilter', 'ifilter'],
  description: 'Apply filters to images (placeholder)',
  async execute(message, args, client) {
    const filter = args[0]?.toLowerCase();
    const filters = ['blur', 'grayscale', 'sepia', 'invert', 'pixelate', 'brightness', 'contrast'];
    
    if (!filter || !filters.includes(filter)) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Invalid Filter**\n> Usage: `imagefilter <filter>`\n> Available: ' + filters.join(', '))
        .setColor(DARK_GRAY);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const attachment = message.attachments.first();
    if (!attachment) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **No Image**\n> Please attach an image to apply the filter.')
        .setColor(DARK_GRAY);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription(`> ◷ **Processing**\n> Applying ${filter} filter...`)
      .setColor(BLURPLE)
      .setFooter({ text: 'Image filtering requires canvas/sharp integration' });
    
    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};