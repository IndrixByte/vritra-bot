const { readJSON, writeJSON } = require('../utils/storage.js');
const { PermissionFlagsBits } = require('discord.js');
const modLogService = require('./modLogService.js');

const ROLE_PERSIST_PATH = './data/role_persist.json';
const JAILS_PATH = './data/jails.json';

const DANGEROUS_PERMISSIONS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ManageWebhooks,
];

function getGuildConfig(guildId) {
  const data = readJSON(ROLE_PERSIST_PATH, {});
  const cfg = data[guildId] || {};
  return {
    enabled: !!cfg.enabled,
    safeMode: cfg.safeMode ?? true,
    maxAgeDays: cfg.maxAgeDays ?? 30,
    users: cfg.users || {},
  };
}

function saveGuildConfig(guildId, updates) {
  const data = readJSON(ROLE_PERSIST_PATH, {});
  const current = getGuildConfig(guildId);
  data[guildId] = { ...current, ...updates };
  writeJSON(ROLE_PERSIST_PATH, data);
  return data[guildId];
}

function isJailed(guildId, userId) {
  const jails = readJSON(JAILS_PATH, {});
  return !!jails[guildId]?.[userId];
}

function saveMemberRoles(member) {
  if (member.user.bot) return false;

  const guildId = member.guild.id;
  const cfg = getGuildConfig(guildId);
  if (!cfg.enabled) return false;

  let rolesToSave = member.roles.cache
    .filter(r => r.id !== member.guild.id)
    .filter(r => !r.managed);

  if (cfg.safeMode) {
    rolesToSave = rolesToSave.filter(r => {
      return !DANGEROUS_PERMISSIONS.some(p => r.permissions.has(p));
    });
  }

  const roleIds = rolesToSave.map(r => r.id);
  if (roleIds.length === 0) return false;

  cfg.users[member.id] = {
    roleIds,
    savedAt: Date.now(),
  };
  saveGuildConfig(guildId, { users: cfg.users });
  return true;
}

async function restoreMemberRoles(member) {
  if (member.user.bot) return false;

  const guildId = member.guild.id;
  const cfg = getGuildConfig(guildId);
  if (!cfg.enabled) return false;

  if (isJailed(guildId, member.id)) {
    return false;
  }

  const saved = cfg.users[member.id];
  if (!saved) return false;

  const maxAgeMs = cfg.maxAgeDays * 24 * 60 * 60 * 1000;
  if (Date.now() - saved.savedAt > maxAgeMs) {
    delete cfg.users[member.id];
    saveGuildConfig(guildId, { users: cfg.users });
    return false;
  }

  const me = member.guild.members.me;
  const validRoleIds = saved.roleIds.filter(roleId => {
    const role = member.guild.roles.cache.get(roleId);
    if (!role) return false;
    if (role.managed) return false;
    if (me && role.position >= me.roles.highest.position) return false;
    return true;
  });

  if (validRoleIds.length === 0) {
    delete cfg.users[member.id];
    saveGuildConfig(guildId, { users: cfg.users });
    return false;
  }

  try {
    await member.roles.add(validRoleIds, 'Role persist on rejoin');
    await modLogService.logModAction(member.guild, {
      action: 'Role Persist Restore',
      target: member.user,
      moderator: member.guild.client.user,
      reason: `Restored ${validRoleIds.length} persisted role(s)`,
      color: 0x5865F2,
    });
  } catch (error) {
    console.error('Role persist restore error:', error);
    return false;
  }

  delete cfg.users[member.id];
  saveGuildConfig(guildId, { users: cfg.users });
  return true;
}

function getSavedRoles(guildId, userId) {
  const cfg = getGuildConfig(guildId);
  return cfg.users[userId] || null;
}

function clearSavedRoles(guildId, userId) {
  const cfg = getGuildConfig(guildId);
  if (cfg.users[userId]) {
    delete cfg.users[userId];
    saveGuildConfig(guildId, { users: cfg.users });
    return true;
  }
  return false;
}

function getTrackedCount(guildId) {
  const cfg = getGuildConfig(guildId);
  return Object.keys(cfg.users).length;
}

function cleanupOldEntries(guildId) {
  const cfg = getGuildConfig(guildId);
  const maxAgeMs = cfg.maxAgeDays * 24 * 60 * 60 * 1000;
  const now = Date.now();
  let cleaned = 0;
  for (const [userId, data] of Object.entries(cfg.users)) {
    if (now - data.savedAt > maxAgeMs) {
      delete cfg.users[userId];
      cleaned++;
    }
  }
  if (cleaned > 0) {
    saveGuildConfig(guildId, { users: cfg.users });
  }
  return cleaned;
}

module.exports = {
  getGuildConfig,
  saveGuildConfig,
  saveMemberRoles,
  restoreMemberRoles,
  getSavedRoles,
  clearSavedRoles,
  getTrackedCount,
  cleanupOldEntries,
};