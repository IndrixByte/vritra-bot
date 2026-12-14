const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');

const DNR_PATH = './data/dnr.json';

module.exports = {
  name: 'dnr',
  aliases: [],
  description: 'Place a user on the Do Not Reply list',
  usage: 'dnr <@user|id> [reason]',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Server permission.');
    }

    const user = await resolveUser(client, message.guild, args[0]);
    if (!user) {
      return sendUsage(message, 'dnr <user> [reason]', 'dnr @user spamming');
    }

    if (user.id === message.author.id) {
      return sendError(message, 'Invalid Usage', 'You cannot place yourself on DNR.');
    }

    if (user.bot) {
      return sendError(message, 'Invalid Usage', 'You cannot place a bot on DNR.');
    }

    const reason = args.slice(1).join(' ') || 'No reason provided';
    const data = readJSON(DNR_PATH, {});
    if (!data[message.guild.id]) data[message.guild.id] = {};

    data[message.guild.id][user.id] = {
      reason,
      addedBy: message.author.id,
      timestamp: Date.now()
    };

    writeJSON(DNR_PATH, data);

    return sendAction(message, `Added **${user.username}** to DNR`);
  }
};