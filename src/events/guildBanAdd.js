const { AuditLogEvent } = require('discord.js');
const antiNukeService = require('../services/antiNukeService.js');

module.exports = {
  name: 'guildBanAdd',
  async execute(ban) {
    if (!ban.guild) return;

    try {
      const fetchedLogs = await ban.guild.fetchAuditLogs({
        limit: 1,
        type: AuditLogEvent.MemberBanAdd
      });

      const banLog = fetchedLogs.entries.first();
      if (!banLog) return;

      const { executor, target, createdTimestamp } = banLog;
      if (!executor || executor.bot) return;
      if (!target || target.id !== ban.user.id) return;
      if (Date.now() - createdTimestamp > 5000) return;

      const triggered = antiNukeService.handleAction(ban.guild.id, executor.id, 'banAdd');
      if (triggered) {
        await antiNukeService.triggerAntinuke(ban.guild, executor, ban.guild.client);
      }
    } catch (error) {
      console.error('Ban add antinuke error:', error);
    }
  }
};
