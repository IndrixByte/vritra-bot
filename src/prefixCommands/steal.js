const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveRole, resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'steal',
  aliases: ['yoink'],
  description: 'Steal an emoji or sticker by message or URL',
  usage: 'steal [name]',
  permissions: 'ManageGuildExpressions',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageGuildExpressions') && !hasPermission(message, 'ManageEmojisAndStickers')) {
      return sendError(message, 'Missing Permission', 'You need Manage Expressions permission.');
    }

    let customName = args.filter(a => !/^<a?:.+?:\d+>$/.test(a) && !/^https?:\/\//i.test(a)).join('_').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32);

    let referenced = null;
    if (message.reference) {
      referenced = await message.fetchReference().catch(() => null);
    }

    const sticker = referenced?.stickers?.first() || message.stickers?.first();
    if (sticker) {
      const name = customName || sticker.name.replace(/[^a-zA-Z0-9_ ]/g, '').slice(0, 30) || 'stolen_sticker';
      try {
        const created = await message.guild.stickers.create({
          file: sticker.url,
          name,
          tags: sticker.tags || 'emoji'
        });
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> ✓ **Sticker Stolen**\n> Added sticker **${created.name}** (\`${created.id}\`).`)
          .setThumbnail(created.url)
          .setColor(COLORS.blurple);
        return message.reply({ embeds: [embed] }).catch(() => {});
      } catch (err) {
        console.error('Steal sticker error:', err);
        return sendError(message, 'Steal Failed', 'Could not add that sticker (server limit reached or unsupported format).');
      }
    }

    const searchPool = `${args.join(' ')} ${referenced?.content || ''}`;
    const emojiMatch = searchPool.match(/<(a?):([a-zA-Z0-9_]+):(\d+)>/);
    const urlArg = args.find(a => /^https?:\/\//i.test(a)) || referenced?.attachments?.first()?.url;

    let emojiUrl = null;
    let emojiName = customName;

    if (emojiMatch) {
      const isAnimated = emojiMatch[1] === 'a';
      emojiName = customName || emojiMatch[2];
      emojiUrl = `https://cdn.discordapp.com/emojis/${emojiMatch[3]}.${isAnimated ? 'gif' : 'png'}?size=128`;
    } else if (urlArg) {
      emojiUrl = urlArg;
      emojiName = customName || 'stolen_emoji';
    }

    if (!emojiUrl) {
      return sendError(message, 'Invalid Usage', 'Reply to a message with a sticker/emoji or pass `<:emoji:id>` and optional `[name]`.');
    }

    try {
      const created = await message.guild.emojis.create({
        attachment: emojiUrl,
        name: emojiName.slice(0, 32) || 'stolen_emoji'
      });
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Emoji Stolen**\n> Added ${created} as \`:${created.name}:\``)
        .setThumbnail(created.imageURL())
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    } catch (err) {
      console.error('Steal emoji error:', err);
      return sendError(message, 'Steal Failed', 'Could not add that emoji (slots full, file > 256KB, or invalid image).');
    }
  }
};