const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'fix',
  aliases: ['doctor', 'diag'],
  description: 'Run a quick diagnostic on permissions and config',
  usage: 'fix',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Guild permission.');
    }

    const me = message.guild.members.me;
    const issues = [];

    if (!me.permissions.has('ManageRoles')) issues.push('Missing `ManageRoles` permission');
    if (!me.permissions.has('ManageMessages')) issues.push('Missing `ManageMessages` permission');
    if (!me.permissions.has('ModerateMembers')) issues.push('Missing `ModerateMembers` (timeout) permission');
    if (!me.permissions.has('ViewAuditLog')) issues.push('Missing `ViewAuditLog` permission (needed for AntiNuke & AuditLog)');

    const jailCfg = readJSON('./data/jail_config.json', {})[message.guild.id];
    const jailRoleId = jailCfg?.roleId || jailCfg?.jailRole;
    if (!jailRoleId) {
      issues.push('Jail role not configured (`\'jailconfig set @role`)');
    } else {
      const role = message.guild.roles.cache.get(jailRoleId);
      if (!role) issues.push('Configured jail role no longer exists');
      else if (role.position >= me.roles.highest.position) issues.push('Jail role is higher than or equal to my highest role');
    }

    const logChannel = message.guild.channels.cache.find(
      c => c.isTextBased() && ['mod-log', 'mod-logs', 'audit-log', 'audit-logs'].includes(c.name)
    );
    if (!logChannel) {
      issues.push('No `#mod-log` or `#audit-log` channel found');
    }

    const embed = new EmbedBuilder()
      .setTitle('⛨ Bot Diagnostic')
      .setColor(issues.length === 0 ? COLORS.blurple : COLORS.gold)
      .setDescription(
        issues.length === 0
          ? '> ✓ **All checks passed!** Bot permissions and core configs look healthy.'
          : issues.map(i => `• ${i}`).join('\n')
      );
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};