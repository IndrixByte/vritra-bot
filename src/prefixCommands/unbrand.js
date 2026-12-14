const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');

module.exports = {
  name: 'unbrand',
  aliases: [],
  description: 'Remove a branded nickname from a user',
  permissions: 'ManageNicknames',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageNicknames')) {
      return sendError(message, 'Missing Permission', 'You need Manage Nicknames permission.');
    }

    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendError(message, 'Invalid Usage', 'Usage: `unbrand <@user|id>`');
    }
    const user = member.user;

    const brandedNicks = readJSON('./data/branded_nicks.json', {});
    const guildBrands = brandedNicks[message.guild.id] || {};
    
    if (!guildBrands[user.id]) {
      return sendError(message, 'Action Failed', 'That user is not branded.');
    }

    const originalNick = guildBrands[user.id].originalNick;
    delete guildBrands[user.id];
    brandedNicks[message.guild.id] = guildBrands;
    writeJSON('./data/branded_nicks.json', brandedNicks);

    try {
      await member.setNickname(originalNick === user.username ? null : originalNick, `Unbranded by ${message.author.tag}`);
      return sendAction(message, `Removed brand from **${user.username}**`);
    } catch (error) {
      console.error('Unbrand error:', error);
      return sendError(message, 'Action Failed', 'Failed to reset nickname.');
    }
  }
};