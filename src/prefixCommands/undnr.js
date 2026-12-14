const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { sendError, sendAction } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');

const DNR_PATH = './data/dnr.json';

module.exports = {
  name: 'undnr',
  aliases: [],
  description: 'Remove a user from the Do Not Reply list',
  usage: 'undnr <@user|id>',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Server permission.');
    }

    const user = await resolveUser(client, message.guild, args[0]);
    if (!user) {
      return sendError(message, 'Invalid Usage', 'Usage: `\'undnr <@user|id>`');
    }

    const data = readJSON(DNR_PATH, {});
    const guildDNR = data[message.guild.id];
    if (!guildDNR || !guildDNR[user.id]) {
      return sendError(message, 'Not Found', `${user.tag} is not on DNR.`);
    }

    delete guildDNR[user.id];
    if (Object.keys(guildDNR).length === 0) delete data[message.guild.id];
    writeJSON(DNR_PATH, data);

    return sendAction(message, `Removed **${user.username}** from DNR`);
  }
};