const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { resolveMember, resolveRole } = require('../utils/resolve.js');

module.exports = {
  name: 'role',
  aliases: ['rol', 'r'],
  description: 'Add or remove roles from a user',
  permissions: 'ManageRoles',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageRoles')) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendError(message, 'Invalid Usage', 'Usage: `role <@user|id> <@role|name|id>[,...]`');
    }

    const roleInput = args.slice(1).join(' ');
    if (!roleInput) {
      return sendError(message, 'Invalid Usage', 'Specify at least one role.');
    }

    const roleArgs = roleInput.split(',').map(r => r.trim()).filter(r => r);
    const roles = [];
    for (const roleArg of roleArgs.slice(0, 5)) {
      const role = await resolveRole(message.guild, roleArg);
      if (role) roles.push(role);
    }

    if (roles.length === 0) {
      return sendError(message, 'Action Failed', 'No valid roles found.');
    }

    const botRole = message.guild.members.me.roles.highest;
    const invalidRoles = roles.filter(r => r.position >= botRole.position || r.managed);
    if (invalidRoles.length > 0) {
      return sendError(message, 'Action Failed', `Cannot manage: ${invalidRoles.map(r => r.name).join(', ')}`);
    }

    const toAdd = roles.filter(r => !member.roles.cache.has(r.id));
    const toRemove = roles.filter(r => member.roles.cache.has(r.id));

    try {
      if (toAdd.length > 0) await member.roles.add(toAdd, `Role command by ${message.author.tag}`);
      if (toRemove.length > 0) await member.roles.remove(toRemove, `Role command by ${message.author.tag}`);

      const changes = [];
      if (toAdd.length) changes.push(`> Added: ${toAdd.map(r => r.name).join(', ')}`);
      if (toRemove.length) changes.push(`> Removed: ${toRemove.map(r => r.name).join(', ')}`);

      return sendAction(message, `Updated roles for **${member.user.username}**`);
    } catch (error) {
      console.error('Role error:', error);
      return sendError(message, 'Action Failed', 'Failed to modify roles.');
    }
  }
};