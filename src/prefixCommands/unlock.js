const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { logModAction } = require('../services/modLogService.js');
const { unlockChannel } = require('../utils/lockManager.js');

module.exports = {
  name: 'unlock',
  aliases: [],
  description: 'Unlock a channel',
  permissions: 'ManageChannels',
  async execute(message, args, client) {
    if (!message.guild) return;
    if (!hasPermission(message, 'ManageChannels')) {
      return sendError(message, 'Missing Permission', 'You need Manage Channels permission.');
    }
    if (args[0] && args[0].toLowerCase() === 'unlock') args = args.slice(1);

    let channel = message.mentions.channels.first();
    if (!channel && args[0]) {
      const q = args[0];
      channel = message.guild.channels.cache.get(q) || message.guild.channels.cache.find(c => c.name === q);
    }
    if (!channel) channel = message.channel;

    const reason = args.slice(channel === message.channel ? 0 : 1).join(' ') || 'No reason provided';
    try {
      await unlockChannel(channel, message.author, reason);
      await logModAction(message.guild, { action: 'Unlock', target: channel, moderator: message.author, reason, color: 0x2B2D31 });
      return sendAction(message, `Unlocked ${channel}`, '🔓');
    } catch (e) {
      console.error('Unlock error:', e);
      return sendError(message, 'Action Failed', 'Failed to unlock channel.');
    }
  }
};