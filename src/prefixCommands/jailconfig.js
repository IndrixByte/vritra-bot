const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const { resolveRole } = require('../utils/resolve.js');

module.exports = {
  name: 'jailconfig',
  aliases: ['jconfig'],
  description: 'Configure jail system',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const subcommand = args[0]?.toLowerCase();
    const config = readJSON('./data/jail_config.json', {});
    const guildConfig = config[message.guild.id] || {};

    if (!subcommand || subcommand === 'show') {
      const roleId = guildConfig.roleId || guildConfig.jailRole;
      const role = roleId ? message.guild.roles.cache.get(roleId) : null;
      const embed = new EmbedBuilder()
        .setDescription(
          role
            ? `> **Jail Configuration**\n> Jail role: ${role} (\`${role.id}\`)`
            : '> **Jail Configuration**\n> Jail role is not configured. Use `jailconfig set @role`.'
        )
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'set') {
      const role = await resolveRole(message.guild, args[1]);
      if (!role) return sendError(message, 'Invalid Usage', 'Usage: `jailconfig set @role|name`');
      if (role.position >= message.guild.members.me.roles.highest.position) {
        return sendError(message, 'Hierarchy Error', 'Role must be below my highest role.');
      }
      guildConfig.roleId = role.id;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/jail_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Jail Role Set**\n> Jail role set to ${role}.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'disable') {
      delete config[message.guild.id];
      writeJSON('./data/jail_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **Jail Disabled**\n> Jail configuration cleared.')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Subcommands: `set @role`, `show`, `disable`');
  }
};