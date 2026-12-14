const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'banner',
  aliases: ['userbanner'],
  description: 'Show user banner',
  async execute(message, args, client) {
    const user = await resolveUser(client, message.guild, args[0]) || message.author;
    const fetched = await client.users.fetch(user.id, { force: true });

    if (!fetched.banner) {
      return sendError(message, 'Not Found', 'This user has no banner.');
    }

    const embed = new EmbedBuilder()
      .setDescription(`> **${fetched.tag}'s Banner**`)
      .setColor(COLORS.blurple)
      .setImage(fetched.bannerURL({ size: 512 }))
      .setThumbnail(fetched.displayAvatarURL({ dynamic: true, size: 64 }));

    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};