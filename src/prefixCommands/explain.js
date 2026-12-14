const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'explain',
  aliases: ['info'],
  description: 'Explain a bot command (usage, aliases, permissions)',
  usage: 'explain <command>',
  async execute(message, args, client) {
    const query = args[0]?.toLowerCase();
    if (!query) {
      return sendError(message, 'Invalid Usage', 'Usage: `explain <command>`');
    }

    const cmd = client.prefixCommands?.get(query);
    if (!cmd) {
      return sendError(message, 'Unknown Command', `No command found matching \`${query}\`.`);
    }

    const perms = Array.isArray(cmd.permissions) ? cmd.permissions.join(', ') : (cmd.permissions || 'None');
    const aliases = cmd.aliases?.length ? cmd.aliases.map(a => `\`${a}\``).join(', ') : 'None';

    const embed = new EmbedBuilder()
      .setTitle(`Command: '${cmd.name}`)
      .setDescription(cmd.description || 'No description.')
      .setColor(COLORS.blurple)
      .addFields(
        { name: 'Usage', value: `\`'${cmd.usage || cmd.name}\``, inline: true },
        { name: 'Aliases', value: aliases, inline: true },
        { name: 'Permissions', value: perms, inline: true }
      );
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};