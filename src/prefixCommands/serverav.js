const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'serverav',
  aliases: ['servericon', 'sicon'],
  description: 'Show server icon',
  async execute(message, args, client) {
    const guild = message.guild;
    if (!guild.icon) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Found**\n> This server has no icon.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription(`> **${guild.name}'s Icon**`)
      .setColor(BLURPLE)
      .setImage(guild.iconURL({ size: 512 }))
      .setThumbnail(guild.iconURL({ size: 64 }));

    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};