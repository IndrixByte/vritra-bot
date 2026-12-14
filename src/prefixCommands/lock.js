const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { logModAction } = require('../services/modLogService.js');
const { lockChannel } = require('../utils/lockManager.js');

module.exports = {
  name: 'lock',
  aliases: [],
  description: 'Lock a channel (deny Send Messages for @everyone)',
  permissions: 'ManageChannels',
  async execute(message, args, client) {
    if (!message.guild) return;
    if (!hasPermission(message, 'ManageChannels')) {
      return sendError(message, 'Missing Permission', 'You need Manage Channels permission.');
    }
    if (args[0] && args[0].toLowerCase() === 'lock') args = args.slice(1);

    let channel = message.mentions.channels.first();
    if (!channel && args[0]) {
      const q = args[0];
      channel = message.guild.channels.cache.get(q) || message.guild.channels.cache.find(c => c.name === q);
    }
    if (!channel) channel = message.channel;

    const reason = args.slice(channel === message.channel ? 0 : 1).join(' ') || 'No reason provided';

    try {
      await lockChannel(channel, message.author, reason);
      await logModAction(message.guild, { action: 'Lock', target: channel, moderator: message.author, reason, color: 0x2B2D31 });
      return sendAction(message, `Locked ${channel}`, '🔒');
    } catch (e) {
      if (e.message === 'Channel already locked') {
        return sendError(message, 'Already Locked', 'This channel is already locked by Vritra.');
      }
      console.error('Lock error:', e);
      return sendError(message, 'Action Failed', 'Failed to lock channel.');
    }
  }
};