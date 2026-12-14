const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'dm',
  aliases: [],
  description: 'Send a direct message to a user',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Server permission.');
    }

    const user = await resolveUser(client, message.guild, args[0]);
    if (!user) {
      return sendError(message, 'Invalid Usage', 'Usage: `dm <@user|id> <message>`');
    }

    const text = args.slice(1).join(' ');
    if (!text) {
      return sendError(message, 'Invalid Usage', 'Usage: `dm <@user|id> <message>`');
    }

    try {
      await user.send(text);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **DM Sent**\n> Message delivered to ${user.tag}.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    } catch (error) {
      console.error('DM error:', error);
      return sendError(message, 'Action Failed', 'Could not send the DM (user may have DMs disabled).');
    }
  }
};