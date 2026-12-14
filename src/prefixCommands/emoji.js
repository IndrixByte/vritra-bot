const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'emoji',
  aliases: ['e', 'enlarge'],
  description: 'Inspect or list custom emojis',
  usage: 'emoji <emoji|list>',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (args[0]?.toLowerCase() === 'list') {
      const emojis = [...message.guild.emojis.cache.values()];
      if (emojis.length === 0) {
        return sendError(message, 'No Emojis', 'This server has no custom emojis.');
      }
      const list = emojis.slice(0, 40).map(e => `${e} \`:${e.name}:\``).join(' ');
      const embed = new EmbedBuilder()
        .setTitle(`Server Emojis (${emojis.length})`)
        .setDescription(list.slice(0, 4000))
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    let target = args[0] || '';
    if (!target && message.reference) {
      const ref = await message.fetchReference().catch(() => null);
      if (ref) target = ref.content;
    }

    const match = target.match(/<(a?):([a-zA-Z0-9_]+):(\d+)>/);
    if (!match) {
      return sendError(message, 'Invalid Usage', 'Provide a custom emoji or use `emoji list`.');
    }

    const animated = match[1] === 'a';
    const name = match[2];
    const id = match[3];
    const url = `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}?size=256`;

    const embed = new EmbedBuilder()
      .setTitle(`:${name}:`)
      .setImage(url)
      .setColor(COLORS.blurple)
      .addFields(
        { name: 'ID', value: `\`${id}\``, inline: true },
        { name: 'Animated', value: animated ? 'Yes' : 'No', inline: true },
        { name: 'URL', value: `[Open](${url})`, inline: true }
      );
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};