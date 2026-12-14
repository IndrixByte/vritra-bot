const { readJSON } = require('./storage.js');
const { PermissionFlagsBits } = require('discord.js');

function loadAbsoluteIds() {
  const data = readJSON('./data/absolutes.json', {});
  const ids = new Set();

  if (Array.isArray(data)) {
    data.forEach(id => ids.add(String(id)));
  } else if (data && typeof data === 'object') {
    const list = data.ids || data.owners || data.absolutes;
    if (Array.isArray(list)) list.forEach(id => ids.add(String(id)));
    else Object.keys(data).forEach(key => ids.add(String(key)));
  }

  return ids;
}

function getOwnerIds() {
  const env = process.env.OWNER_IDS || process.env.OWNER_ID || '';
  const envIds = env.split(',').map(s => s.trim()).filter(Boolean);
  return new Set([...envIds, ...loadAbsoluteIds()]);
}

function isOwner(userId) {
  if (!userId) return false;
  return getOwnerIds().has(String(userId));
}

function isAbsolute(userId) {
  if (!userId) return false;
  return loadAbsoluteIds().has(String(userId));
}

function hasPermission(message, permissionBit) {
  if (isOwner(message.author?.id)) return true;
  if (!message.guild || !message.member) return false;

  if (message.member.permissions.has('Administrator')) {
    return true;
  }

  const required = Array.isArray(permissionBit) ? permissionBit : [permissionBit];

  const validBits = required.filter(bit => {
    if (typeof bit === 'string') return Object.prototype.hasOwnProperty.call(PermissionFlagsBits, bit);
    return true;
  });
  if (validBits.length !== required.length) return false;

  if (validBits.every(bit => message.member.permissions.has(bit))) {
    return true;
  }

  const tempRoles = readJSON('./data/temp_roles.json', {});
  const guildRoles = tempRoles[message.guild.id] || [];

  for (const roleData of guildRoles) {
    if (roleData.expiresAt && Date.now() > roleData.expiresAt) continue;
    if (message.member.roles.cache.has(roleData.roleId)) {
      const role = message.guild.roles.cache.get(roleData.roleId);
      if (role && validBits.every(bit => role.permissions.has(bit))) {
        return true;
      }
    }
  }

  return false;
}

module.exports = { hasPermission, getOwnerIds, isOwner, isAbsolute };