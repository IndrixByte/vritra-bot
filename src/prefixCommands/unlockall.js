const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { logModAction } = require('../services/modLogService.js');
const { unlockChannel, getLocks } = require('../utils/lockManager.js');

module.exports = {
  name: 'unlockall',
  aliases: [],
  description: 'Unlock all channels locked by Vritra',
  permissions: 'ManageChannels',
  async execute(message, args, client) {
    if (!message.guild) return;
    if (!hasPermission(message, 'ManageChannels')) {
      return sendError(message, 'Missing Permission', 'You need Manage Channels permission.');
    }
    if (args[0] && args[0].toLowerCase() === 'unlockall') args = args.slice(1);

    const reason = args.join(' ') || 'No reason provided';

    const locks = getLocks();
    const guildLocks = locks[message.guild.id];
    if (!guildLocks || Object.keys(guildLocks).length === 0) {
      return sendError(message, 'No Locked Channels', 'No channels are currently locked by Vritra.');
    }

    let unlocked = 0;
    let failed = 0;
    for (const channelId of Object.keys(guildLocks)) {
      const channel = message.guild.channels.cache.get(channelId);
      if (!channel) {
        failed++;
        continue;
      }
      try {
        await unlockChannel(channel, message.author, reason);
        unlocked++;
      } catch (e) {
        console.error('Unlockall error:', e);
        failed++;
      }
    }

    if (unlocked === 0) {
      return sendError(message, 'No Channels Unlocked', 'Failed to unlock any channels.');
    }

    await logModAction(message.guild, { action: 'Unlock All', target: `${unlocked} channel(s)`, moderator: message.author, reason, color: 0x2B2D31 });
    return sendAction(message, `Restored **${unlocked}** channel(s)${failed ? ` (${failed} failed)` : ''}`, '🔓');
  }
};