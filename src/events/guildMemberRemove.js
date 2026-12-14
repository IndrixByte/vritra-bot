const { AuditLogEvent } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const antiNukeService = require('../services/antiNukeService.js');
const rolePersistService = require('../services/rolePersistService.js');

const RECENT_WINDOW_MS = 5000;
const JOIN_LEAVES_PATH = './data/join_leaves.json';

function appendJoinLeave(guildId, userId, type) {
  const data = readJSON(JOIN_LEAVES_PATH, {});
  const guildData = data[guildId] || {};
  const entries = (guildData[userId] || []).slice();
  entries.push({ type, at: Date.now() });
  guildData[userId] = entries.slice(-15);
  data[guildId] = guildData;
  writeJSON(JOIN_LEAVES_PATH, data);
}

function wasRecentlyActioned(logs, targetId) {
  return logs.entries.some(
    e => e.target?.id === targetId
      && e.executor && !e.executor.bot
      && Date.now() - e.createdTimestamp <= RECENT_WINDOW_MS
  );
}

module.exports = {
  name: 'guildMemberRemove',
  async execute(member) {
    const guild = member.guild;
    if (!guild) return;

    let kickLogs, banLogs;
    try {
      [kickLogs, banLogs] = await Promise.all([
        guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 1 }),
        guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 1 }),
      ]);
    } catch (error) {
      console.error('Failed to fetch audit logs on member remove:', error);
      return;
    }

    const kickLog = kickLogs.entries.first();
    if (kickLog) {
      const { executor, target, createdTimestamp } = kickLog;
      if (executor && !executor.bot && Date.now() - createdTimestamp <= 5000 && target.id === member.id) {
        const triggered = antiNukeService.handleAction(guild.id, executor.id, 'kickAdd');
        if (triggered) {
          await antiNukeService.triggerAntinuke(guild, executor, guild.client);
        }
      }
    }

    // Don't persist roles for users who were kicked or banned recently.
    if (wasRecentlyActioned(kickLogs, member.id) || wasRecentlyActioned(banLogs, member.id)) return;

    const cfg = rolePersistService.getGuildConfig(guild.id);
    if (cfg.enabled) {
      rolePersistService.saveMemberRoles(member);
    }

    try { appendJoinLeave(guild.id, member.id, 'leave'); } catch (e) { console.error('join_leaves record error:', e); }
  }
};