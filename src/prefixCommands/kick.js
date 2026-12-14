const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

module.exports = {
  name: 'kick',
  aliases: ['k'],
  description: 'Kick a user from the server',
  permissions: 'KickMembers',
  async execute(message, args, client) {
    if (!hasPermission(message, 'KickMembers')) {
      return sendError(message, 'Missing Permission', 'You need Kick Members permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendUsage(message, 'kick <user> [reason]', 'kick @user disruptive');
    }
    const user = member.user;

    if (!member.kickable) {
      return sendError(message, 'Action Failed', 'I cannot kick that user.');
    }
    if (member.roles.highest.position >= message.member.roles.highest.position) {
      return sendError(message, 'Action Failed', 'Cannot kick someone with higher or equal role.');
    }

    const reason = args.slice(1).join(' ') || 'No reason provided';

    try {
      await member.kick(`${message.author.tag}: ${reason}`);
      return sendAction(message, `Kicked **${user.username}**`);
    } catch (error) {
      console.error('Kick error:', error);
      return sendError(message, 'Action Failed', 'Failed to kick user.');
    }
  }
};
