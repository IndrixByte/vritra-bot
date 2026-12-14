const { COLORS, avatarURL, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'avatar',
  aliases: ['av', 'pfp'],
  description: 'Show user avatar',
  async execute(message, args, client) {
    const user = await resolveUser(client, message.guild, args[0]) || message.author;
    const embed = new EmbedBuilder()
      .setDescription(`> **${user.tag}'s Avatar**`)
      .setColor(COLORS.blurple)
      .setImage(user.displayAvatarURL({ dynamic: true, size: 512 }))
      .setThumbnail(avatarURL(user));
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};