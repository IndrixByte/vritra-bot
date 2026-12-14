const { AuditLogEvent } = require('discord.js');
const antiNukeService = require('../services/antiNukeService.js');

module.exports = {
  name: 'guildRoleDelete',
  async execute(role) {
    if (!role.guild) return;

    try {
      const fetchedLogs = await role.guild.fetchAuditLogs({
        limit: 1,
        type: AuditLogEvent.RoleDelete
      });

      const deletionLog = fetchedLogs.entries.first();
      if (!deletionLog) return;

      const { executor, target, createdTimestamp } = deletionLog;
      if (!executor || executor.bot) return;
      if (!target || target.id !== role.id) return;
      if (Date.now() - createdTimestamp > 5000) return;

      const triggered = antiNukeService.handleAction(role.guild.id, executor.id, 'roleDelete');
      if (triggered) {
        await antiNukeService.triggerAntinuke(role.guild, executor, role.guild.client);
      }
    } catch (error) {
      console.error('Role delete antinuke error:', error);
    }
  }
};
