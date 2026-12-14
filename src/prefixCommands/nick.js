const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

module.exports = {
  name: 'nick',
  aliases: ['nickname'],
  description: 'Change a user\'s nickname',
  permissions: 'ManageNicknames',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageNicknames')) {
      return sendError(message, 'Missing Permission', 'You need Manage Nicknames permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    const newNick = args.slice(1).join(' ').trim();

    if (!member) {
      return sendError(message, 'Invalid Usage', 'Usage: `nick <@user|id> <new nickname>`');
    }

    if (!member.manageable) {
      return sendError(message, 'Action Failed', 'I cannot manage that user.');
    }

    const oldName = member.nickname || member.user.globalName || member.user.username;

    try {
      if (!newNick) {
        if (!member.nickname) {
          return sendError(message, 'No Nickname', `${member} is already using their default name.`);
        }
        await member.setNickname(null, `Nickname changed by ${message.author.tag}`);
        return sendAction(message, `Reset **${member.user.username}**'s nickname`);
      }

      await member.setNickname(newNick, `Nickname changed by ${message.author.tag}`);
      return sendAction(message, `Changed **${member.user.username}**'s nickname to \`${newNick}\``);
    } catch (error) {
      console.error('Nick error:', error);
      return sendError(message, 'Action Failed', 'Failed to change nickname.');
    }
  }
};