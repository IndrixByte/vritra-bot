const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'sticker',
  aliases: ['stk'],
  description: 'Inspect a sticker by replying to a message or list server stickers',
  usage: 'sticker [list]',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (args[0]?.toLowerCase() === 'list') {
      const stickers = [...message.guild.stickers.cache.values()];
      if (stickers.length === 0) {
        return sendError(message, 'No Stickers', 'This server has no custom stickers.');
      }
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setTitle(`Server Stickers (${stickers.length})`)
        .setDescription(stickers.slice(0, 25).map(s => `**${s.name}** (\`${s.id}\`)`).join('\n'))
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    let sticker = message.stickers?.first();
    if (!sticker && message.reference) {
      const ref = await message.fetchReference().catch(() => null);
      sticker = ref?.stickers?.first() || null;
    }

    if (!sticker) {
      return sendError(message, 'Invalid Usage', 'Reply to a message containing a sticker, or use `sticker list`.');
    }

    const embed = brandEmbed(new EmbedBuilder(), client)
      .setTitle(sticker.name)
      .setImage(sticker.url)
      .setColor(COLORS.blurple)
      .addFields(
        { name: 'ID', value: `\`${sticker.id}\``, inline: true },
        { name: 'URL', value: `[Open](${sticker.url})`, inline: true }
      );
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};