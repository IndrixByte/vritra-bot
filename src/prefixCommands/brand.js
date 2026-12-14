const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

module.exports = {
  name: 'brand',
  aliases: [],
  description: 'Add a branded nickname to a user',
  permissions: 'ManageNicknames',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageNicknames')) {
      return sendError(message, 'Missing Permission', 'You need Manage Nicknames permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendError(message, 'Invalid Usage', 'Usage: `brand @user <brand text>`');
    }
    const user = member.user;
    const brandText = args.slice(1).join(' ');
    
    if (!brandText) {
      return sendError(message, 'Invalid Usage', 'Usage: `brand @user <brand text>`');
    }

    if (!member.manageable) {
      return sendError(message, 'Action Failed', 'I cannot manage that user.');
    }

    const brandedNicks = readJSON('./data/branded_nicks.json', {});
    const guildBrands = brandedNicks[message.guild.id] || {};
    
    guildBrands[user.id] = {
      brand: brandText,
      originalNick: member.nickname || user.username,
      moderator: message.author.id,
      timestamp: Date.now()
    };
    
    brandedNicks[message.guild.id] = guildBrands;
    writeJSON('./data/branded_nicks.json', brandedNicks);

    try {
      const newNick = `[${brandText}] ${member.nickname || user.username}`;
      await member.setNickname(newNick, `Branded by ${message.author.tag}`);
      return sendAction(message, `Branded **${user.username}**`);
    } catch (error) {
      console.error('Brand error:', error);
      return sendError(message, 'Action Failed', 'Failed to set nickname.');
    }
  }
};