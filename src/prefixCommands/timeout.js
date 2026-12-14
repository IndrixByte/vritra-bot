const { hasPermission } = require('../utils/checkPerms.js');
const { resolveMember } = require('../utils/resolve.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');

function parseDuration(str) {
  const match = str.match(/^(\d+)([smhd])$/);
  if (!match) return null;
  const value = parseInt(match[1]);
  const unit = match[2];
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * multipliers[unit];
}

module.exports = {
  name: 'timeout',
  aliases: ['mute', 'to'],
  description: 'Timeout a user',
  permissions: 'ModerateMembers',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ModerateMembers')) {
      return sendError(message, 'Missing Permission', 'You need Moderate Members permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    const durationStr = args[1];
    if (!member || !durationStr) {
      return sendUsage(message, 'timeout <user> <duration> [reason]', 'timeout @user 10m spamming');
    }

    const duration = parseDuration(durationStr);
    if (!duration || duration > 28 * 24 * 60 * 60 * 1000) {
      return sendError(message, 'Invalid Duration', 'Max 28d. Format: 10m, 1h, 2d');
    }

    if (!member.moderatable) {
      return sendError(message, 'Action Failed', 'I cannot timeout that user.');
    }
    if (member.roles.highest.position >= message.member.roles.highest.position) {
      return sendError(message, 'Action Failed', 'Cannot timeout someone with higher or equal role.');
    }

    const reason = args.slice(2).join(' ') || 'No reason provided';
    const user = member.user;

    try {
      await member.timeout(duration, `${message.author.tag}: ${reason}`);
      return sendAction(message, `Timed out **${member.user.username}** for ${durationStr}`);
    } catch (error) {
      console.error('Timeout error:', error);
      return sendError(message, 'Action Failed', 'Failed to timeout user.');
    }
  }
};
