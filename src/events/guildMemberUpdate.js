const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS } = require('../utils/ui.js');

const PROTECTED_PATH = './data/protected.json';
const JAIL_CONFIG_PATH = './data/jail_config.json';
const JAILS_PATH = './data/jails.json';
const MODLOG_CONFIG_PATH = './data/modlog_config.json';
const ROLE_HISTORY_PATH = './data/role_history.json';

const SNAPSHOT_TTL_MS = 15_000;

const processing = new Set();
// Short-lived snapshots of a protected member's non-managed roles, keyed by
// `${guild.id}:${member.id}`. Another bot may strip roles in one API call and
// add the jail role in a second call; the snapshot bridges the two events.
const preJailRoleSnapshots = new Map();

function snapshotKey(guild, member) {
  return `${guild.id}:${member.id}`;
}

function updateSnapshot(guild, member, roleIds) {
  if (!roleIds.length) return;
  const key = snapshotKey(guild, member);
  const now = Date.now();
  const existing = preJailRoleSnapshots.get(key);
  const merged = new Set(existing && existing.expiresAt > now ? existing.roles : []);
  for (const id of roleIds) merged.add(id);
  preJailRoleSnapshots.set(key, { roles: [...merged], expiresAt: now + SNAPSHOT_TTL_MS });
}

function readSnapshot(guild, member) {
  const snap = preJailRoleSnapshots.get(snapshotKey(guild, member));
  if (snap && snap.expiresAt > Date.now()) return snap.roles;
  return [];
}

function clearSnapshot(guild, member) {
  preJailRoleSnapshots.delete(snapshotKey(guild, member));
}

function resolveJailRole(guild, member) {
  const config = readJSON(JAIL_CONFIG_PATH, {})[guild.id];
  const roleId = config?.roleId || config?.jailRole;
  if (roleId) {
    const role = guild.roles.cache.get(roleId);
    if (role) return role;
  }
  return member.roles.cache.find(r => r.name.toLowerCase() === 'jailed')
    || guild.roles.cache.find(r => r.name.toLowerCase() === 'jailed')
    || null;
}

function resolveModLogChannel(guild) {
  const modlogConfig = readJSON(MODLOG_CONFIG_PATH, {});
  if (modlogConfig[guild.id]) {
    const configured = guild.channels.cache.get(modlogConfig[guild.id]);
    if (configured) return configured;
  }
  return guild.channels.cache.find(
    c => c.isTextBased() && ['mod-log', 'mod-logs', 'audit-log', 'audit-logs'].includes(c.name)
  ) || null;
}

module.exports = {
  name: 'guildMemberUpdate',
  async execute(oldMember, newMember, client) {
    const guild = newMember.guild;
    if (!guild) return;

    const lockKey = `${guild.id}:${newMember.id}`;
    if (processing.has(lockKey)) return;
    processing.add(lockKey);

    try {
      // Record role changes for rolehistory / dossier
      const oldIds = new Set(oldMember.roles.cache.keys());
      const newIds = new Set(newMember.roles.cache.keys());
      const addedRoles = [...newIds].filter(id => !oldIds.has(id) && id !== guild.id);
      const removedRoles = [...oldIds].filter(id => !newIds.has(id) && id !== guild.id);
      if (addedRoles.length > 0 || removedRoles.length > 0) {
        const hist = readJSON(ROLE_HISTORY_PATH, {});
        if (!hist[guild.id]) hist[guild.id] = {};
        if (!hist[guild.id][newMember.id]) hist[guild.id][newMember.id] = [];
        hist[guild.id][newMember.id].unshift({
          added: addedRoles,
          removed: removedRoles,
          timestamp: Date.now()
        });
        hist[guild.id][newMember.id] = hist[guild.id][newMember.id].slice(0, 25);
        writeJSON(ROLE_HISTORY_PATH, hist);
      }

      const protectedData = readJSON(PROTECTED_PATH, {});
      const guildProtected = protectedData[guild.id] || [];
      if (!guildProtected.includes(newMember.id)) return;

      const jailRole = resolveJailRole(guild, newMember);
      const jailRoleId = jailRole?.id || null;

      // Snapshot non-managed roles the protected user just lost (excluding the
      // jail role itself) so a follow-up jail-role event can restore them.
      const removedNonManaged = removedRoles.filter(id => {
        if (id === jailRoleId) return false;
        const role = guild.roles.cache.get(id);
        return role && !role.managed && role.id !== guild.id;
      });
      if (removedNonManaged.length > 0) {
        updateSnapshot(guild, newMember, removedNonManaged);
      }

      const hasJailRole = jailRole
        ? newMember.roles.cache.has(jailRole.id)
        : newMember.roles.cache.some(r => r.name.toLowerCase() === 'jailed');
      const wasJailed = hasJailRole && (jailRole
        ? !oldMember.roles.cache.has(jailRole.id)
        : !oldMember.roles.cache.some(r => r.name.toLowerCase() === 'jailed'));

      const newTimeout = newMember.communicationDisabledUntil
        && (!oldMember.communicationDisabledUntil || newMember.communicationDisabledUntil.getTime() !== oldMember.communicationDisabledUntil.getTime());

      if (!wasJailed && !newTimeout) return;

      const removed = [];

      if (wasJailed && hasJailRole) {
        const jails = readJSON(JAILS_PATH, {});
        const guildJails = jails[guild.id];
        const jailEntry = guildJails && guildJails[newMember.id];

        let restoreIds;
        if (jailEntry && Array.isArray(jailEntry.roles)) {
          // Our bot recorded the pre-jail roles: restore exactly those.
          restoreIds = jailEntry.roles;
          delete guildJails[newMember.id];
          if (Object.keys(guildJails).length === 0) delete jails[guild.id];
          writeJSON(JAILS_PATH, jails);
        } else {
          // No record (another bot jailed them): use the snapshot, falling back
          // to whatever non-managed roles the member still had before this event.
          const snap = readSnapshot(guild, newMember);
          const oldNonManaged = oldMember.roles.cache
            .filter(r => !r.managed && r.id !== guild.id && r.id !== jailRoleId)
            .map(r => r.id);
          restoreIds = [...new Set([...snap, ...oldNonManaged])];
        }

        // Preserve managed roles (e.g. Server Booster) and only restore existing,
        // non-managed roles that sit below the bot's highest role.
        const botHighest = guild.members.me?.roles.highest.position ?? 0;
        const currentManaged = newMember.roles.cache.filter(r => r.managed).map(r => r.id);
        const restorable = restoreIds.filter(id => {
          const role = guild.roles.cache.get(id);
          return role && !role.managed && role.id !== guild.id && role.id !== jailRoleId && role.position < botHighest;
        });
        const finalRoles = [...new Set([...currentManaged, ...restorable])];

        await newMember.roles.set(finalRoles, 'Overcross: restoring protected user roles').catch(() => {});
        clearSnapshot(guild, newMember);
        removed.push('jail role + roles restored');
      }

      if (newTimeout) {
        await newMember.timeout(null, 'Overcross: protected user').catch(() => {});
        removed.push('timeout');
      }

      if (!removed.length) return;

      const modChannel = resolveModLogChannel(guild);
      if (modChannel) {
        const embed = new EmbedBuilder()
          .setDescription(`> ⛫ **Overcross Protection**\n> Protected user bypassed ${removed.join(' + ')}.`)
          .setColor(COLORS.blurple)
          .addFields(
            { name: 'User', value: `<@${newMember.id}> (${newMember.id})`, inline: true },
            { name: 'Removed', value: removed.join(', '), inline: true }
          );
        modChannel.send({ embeds: [embed] }).catch(() => {});
      }
    } catch (e) {
      console.error('guildMemberUpdate error', e);
    } finally {
      processing.delete(lockKey);
    }
  }
};