const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

const JAILS_PATH = './data/jails.json';
const JAIL_CONFIG_PATH = './data/jail_config.json';

function parseDurationMs(token) {
  if (!token || !/^\d+[smhd]$/i.test(token)) return null;
  const num = parseInt(token.slice(0, -1), 10);
  const unit = token.slice(-1).toLowerCase();
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
  if (!num || !mult) return null;
  return Math.min(num * mult, 30 * 86400000);
}

module.exports = {
  name: 'jail',
  aliases: ['j'],
  description: 'Jail a user (optional duration like 30m, 2h, 1d)',
  usage: 'jail <@user|id> [duration] [reason]',
  permissions: 'ManageRoles',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageRoles')) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendUsage(message, 'jail <user> [duration] [reason]', 'jail @user 30m spamming');
    }
    if (member.id === message.author.id) {
      return sendError(message, 'Action Failed', 'You cannot jail yourself.');
    }
    if (!member.manageable) {
      return sendError(message, 'Action Failed', 'I cannot manage that user.');
    }

    const jailConfig = readJSON(JAIL_CONFIG_PATH, {});
    const config = jailConfig[message.guild.id];
    const jailRoleId = config?.roleId || config?.jailRole;

    let jailRole = jailRoleId ? message.guild.roles.cache.get(jailRoleId) : null;
    if (!jailRole) {
      jailRole = message.guild.roles.cache.find(r => r.name.toLowerCase() === 'jailed');
    }
    if (!jailRole) {
      return sendError(message, 'Configuration Missing', 'Jail role not configured. Use `jailconfig set @role`');
    }
    if (jailRole.position >= message.guild.members.me.roles.highest.position) {
      return sendError(message, 'Action Failed', 'Jail role is higher than my highest role.');
    }

    if (member.roles.cache.has(jailRole.id)) {
      return sendError(message, 'Action Failed', 'User is already jailed.');
    }

    const durationMs = parseDurationMs(args[1]);
    const reason = (durationMs ? args.slice(2) : args.slice(1)).join(' ') || 'No reason provided';
    const expiresAt = durationMs ? Date.now() + durationMs : null;

    const previousRoles = member.roles.cache
      .filter(r => r.id !== message.guild.id && !r.managed)
      .map(r => r.id);
    const managedRoles = member.roles.cache
      .filter(r => r.managed)
      .map(r => r.id);

    const jailsData = readJSON(JAILS_PATH, {});
    if (!jailsData[message.guild.id]) jailsData[message.guild.id] = {};
    jailsData[message.guild.id][member.id] = {
      roles: previousRoles,
      jailedBy: message.author.id,
      reason,
      hard: false,
      timestamp: Date.now(),
      expiresAt
    };
    writeJSON(JAILS_PATH, jailsData);

    try {
      await member.roles.set(
        [...new Set([...managedRoles, jailRole.id])],
        `Jailed by ${message.author.tag}: ${reason}`
      );
      return sendAction(message, `Jailed **${member.user.username}**`);
    } catch (error) {
      console.error('Jail error:', error);
      return sendError(message, 'Action Failed', 'Failed to jail user.');
    }
  }
};