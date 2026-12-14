const { hasPermission, isOwner } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

const JAILS_PATH = './data/jails.json';
const JAIL_CONFIG_PATH = './data/jail_config.json';

module.exports = {
  name: 'unjail',
  aliases: ['uj'],
  description: 'Unjail a user (restore roles)',
  usage: 'unjail <@user|id>',
  permissions: 'ManageRoles',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageRoles')) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendError(message, 'Invalid Usage', 'Usage: `unjail <@user|id>`');
    }
    if (!member.manageable) {
      return sendError(message, 'Action Failed', 'I cannot manage that user.');
    }

    const jailsData = readJSON(JAILS_PATH, {});
    const guildData = jailsData[message.guild.id] || {};
    const userData = guildData[member.id];

    const jailConfig = readJSON(JAIL_CONFIG_PATH, {})[message.guild.id];
    const jailRoleId = jailConfig?.roleId || jailConfig?.jailRole;
    const jailRole = (jailRoleId ? message.guild.roles.cache.get(jailRoleId) : null)
      || message.guild.roles.cache.find(r => r.name.toLowerCase() === 'jailed');

    if (!userData && !(jailRole && member.roles.cache.has(jailRole.id))) {
      return sendError(message, 'Action Failed', 'User is not jailed.');
    }

    if (userData?.hard && !message.member.permissions.has('Administrator') && !isOwner(message.author.id)) {
      return sendError(message, 'Hard Jail Active', 'This user is hard-jailed. Only an Administrator can unjail them.');
    }

    const botHighest = message.guild.members.me?.roles.highest.position ?? 0;
    const savedRoles = Array.isArray(userData?.roles) ? userData.roles : [];
    const validRoles = savedRoles.filter(roleId => {
      const role = message.guild.roles.cache.get(roleId);
      return role && !role.managed && role.id !== message.guild.id && (!jailRole || role.id !== jailRole.id) && role.position < botHighest;
    });

    const managedRoles = member.roles.cache.filter(r => r.managed).map(r => r.id);
    const finalRoles = [...new Set([...managedRoles, ...validRoles])];

    if (userData) {
      delete guildData[member.id];
      if (Object.keys(guildData).length === 0) delete jailsData[message.guild.id];
      writeJSON(JAILS_PATH, jailsData);
    }

    try {
      await member.roles.set(finalRoles, `Unjailed by ${message.author.tag}`);
      return sendAction(message, `Unjailed **${member.user.username}**`);
    } catch (error) {
      console.error('Unjail error:', error);
      return sendError(message, 'Action Failed', 'Failed to unjail user.');
    }
  }
};