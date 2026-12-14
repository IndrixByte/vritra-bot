const { EmbedBuilder } = require('discord.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveRole } = require('../utils/resolve.js');

module.exports = {
  name: 'roleinfo',
  aliases: ['ri', 'rolei'],
  description: 'Show role info',
  async execute(message, args, client) {
    const role = await resolveRole(message.guild, args.join(' '));
    if (!role) {
      return sendError(message, 'Not Found', 'Role not found.');
    }

    const embed = new EmbedBuilder()
      .setDescription(`> **Role: ${role.name}**`)
      .setColor(role.color || COLORS.blurple)
      .addFields(
        { name: 'ID', value: role.id, inline: true },
        { name: 'Color', value: role.hexColor, inline: true },
        { name: 'Position', value: role.position.toString(), inline: true },
        { name: 'Members', value: role.members.size.toString(), inline: true },
        { name: 'Hoisted', value: role.hoist ? 'Yes' : 'No', inline: true },
        { name: 'Mentionable', value: role.mentionable ? 'Yes' : 'No', inline: true },
        { name: 'Managed', value: role.managed ? 'Yes' : 'No', inline: true },
        { name: 'Created', value: `<t:${Math.floor(role.createdTimestamp / 1000)}:F>`, inline: true },
        { name: 'Permissions', value: role.permissions.toArray().join(', ') || 'None', inline: false }
      );

    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};