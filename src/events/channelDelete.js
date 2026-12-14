const { AuditLogEvent } = require('discord.js');
const antiNukeService = require('../services/antiNukeService.js');

module.exports = {
  name: 'channelDelete',
  async execute(channel) {
    if (!channel.guild) return;

    try {
      const fetchedLogs = await channel.guild.fetchAuditLogs({
        limit: 1,
        type: AuditLogEvent.ChannelDelete
      });

      const deletionLog = fetchedLogs.entries.first();
      if (!deletionLog) return;

      const { executor, target, createdTimestamp } = deletionLog;
      if (!executor || executor.bot) return;
      if (!target || target.id !== channel.id) return;
      if (Date.now() - createdTimestamp > 5000) return;

      const triggered = antiNukeService.handleAction(channel.guild.id, executor.id, 'channelDelete');
      if (triggered) {
        await antiNukeService.triggerAntinuke(channel.guild, executor, channel.guild.client);
      }
    } catch (error) {
      console.error('Channel delete antinuke error:', error);
    }
  }
};
