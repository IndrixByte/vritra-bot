const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder, AuditLogEvent } = require('discord.js');

module.exports = {
  name: 'rollback',
  aliases: [],
  description: 'Restore a recently deleted channel or role',
  usage: 'rollback [channel|role]',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const typeArg = (args[0] || 'channel').toLowerCase();

    try {
      if (typeArg === 'role') {
        const logs = await message.guild.fetchAuditLogs({ type: AuditLogEvent.RoleDelete, limit: 1 });
        const entry = logs.entries.first();
        if (!entry) return sendError(message, 'Nothing to Rollback', 'No recent role deletion found in audit logs.');

        const nameChange = entry.changes?.find(c => c.key === 'name');
        const colorChange = entry.changes?.find(c => c.key === 'color');
        const role = await message.guild.roles.create({
          name: nameChange?.old || 'restored-role',
          color: colorChange?.old || undefined,
          reason: `Rollback by ${message.author.tag}`
        });
        const embed = new EmbedBuilder()
          .setDescription(`> ✓ **Role Rolled Back**\n> Recreated role ${role} (\`${role.name}\`).`)
          .setColor(COLORS.blurple);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      const logs = await message.guild.fetchAuditLogs({ type: AuditLogEvent.ChannelDelete, limit: 1 });
      const entry = logs.entries.first();
      if (!entry) return sendError(message, 'Nothing to Rollback', 'No recent channel deletion found in audit logs.');

      const nameChange = entry.changes?.find(c => c.key === 'name');
      const typeChange = entry.changes?.find(c => c.key === 'type');
      const channel = await message.guild.channels.create({
        name: nameChange?.old || 'restored-channel',
        type: typeof typeChange?.old === 'number' ? typeChange.old : 0,
        reason: `Rollback by ${message.author.tag}`
      });
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Channel Rolled Back**\n> Recreated ${channel}.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    } catch (error) {
      console.error('Rollback error:', error);
      return sendError(message, 'Rollback Failed', 'Could not inspect audit logs or recreate the item.');
    }
  }
};