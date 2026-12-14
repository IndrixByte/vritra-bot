const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

function parseDuration(str) {
  if (!str) return null;
  const m = String(str).trim().match(/^(\d+)([smhd])$/i);
  if (!m) return null;
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2].toLowerCase()];
  return parseInt(m[1], 10) * mult;
}

module.exports = {
  name: 'imute',
  aliases: ['im'],
  description: 'Timeout a user (Discord native timeout)',
  usage: 'imute <@user|id> <duration> [reason]',
  permissions: ['ModerateMembers'],
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ModerateMembers')) {
      return sendError(message, 'Missing Permission', 'You need Moderate Members permission to use this command.');
    }

    const targetMember = await resolveMember(message.guild, args[0]);
    if (!targetMember) return sendUsage(message, 'imute <user> <duration> [reason]', 'imute @user 10m spamming');

    if (targetMember.id === message.author.id) {
      return sendError(message, 'Action Failed', 'You cannot timeout yourself.');
    }

    if (targetMember.permissions.has('Administrator')) {
      return sendError(message, 'Action Failed', 'Cannot timeout an administrator.');
    }

    if (!targetMember.moderatable) {
      return sendError(message, 'Action Failed', 'I cannot moderate that user (higher role hierarchy).');
    }

    const durationStr = args[1];
    if (!durationStr) return sendUsage(message, 'imute <user> <duration> [reason]', 'imute @user 10m spamming');

    const duration = parseDuration(durationStr);
    if (!duration || duration > 2419200000 || duration < 1000) {
      return sendError(message, 'Invalid Duration', 'Must be between 1 second and 28 days.');
    }

    const reason = args.slice(2).join(' ') || 'No reason provided';

    try {
      await targetMember.timeout(duration, `Timed out by ${message.author.tag}: ${reason}`);
    } catch (error) {
      console.error('Timeout error:', error);
      return sendError(message, 'Action Failed', 'Failed to timeout user.');
    }

    return sendAction(message, `Timed out **${targetMember.user.username}** for ${durationStr}`);
  }
};