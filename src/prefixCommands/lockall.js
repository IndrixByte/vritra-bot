const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { logModAction } = require('../services/modLogService.js');
const { lockChannel } = require('../utils/lockManager.js');
const { ChannelType, PermissionFlagsBits } = require('discord.js');

function isSendMessagesDenied(channel) {
  const overwrite = channel.permissionOverwrites.cache.get(channel.guild.roles.everyone.id);
  if (!overwrite) return false;
  return overwrite.deny.has(PermissionFlagsBits.SendMessages);
}

module.exports = {
  name: 'lockall',
  aliases: [],
  description: 'Lock all text and announcement channels',
  permissions: 'ManageChannels',
  async execute(message, args, client) {
    if (!message.guild) return;
    if (!hasPermission(message, 'ManageChannels')) {
      return sendError(message, 'Missing Permission', 'You need Manage Channels permission.');
    }
    if (args[0] && args[0].toLowerCase() === 'lockall') args = args.slice(1);

    const reason = args.join(' ') || 'No reason provided';

    const channels = message.guild.channels.cache.filter(
      c => (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement)
        && !isSendMessagesDenied(c)
    );

    let locked = 0;
    let skipped = 0;
    for (const [, channel] of channels) {
      try {
        await lockChannel(channel, message.author, reason);
        locked++;
      } catch (e) {
        if (e.message === 'Channel already locked') {
          skipped++;
        } else {
          console.error('Lockall error:', e);
        }
      }
    }

    if (locked === 0) {
      return sendError(message, 'No Channels Locked', 'All channels are already locked or are read-only.');
    }

    await logModAction(message.guild, { action: 'Lock All', target: `${locked} channel(s)`, moderator: message.author, reason, color: 0x2B2D31 });
    return sendAction(message, `Locked **${locked}** channel(s)${skipped ? ` (${skipped} skipped)` : ''}`, '🔒');
  }
};