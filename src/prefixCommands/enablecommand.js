const { hasPermission } = require('../utils/checkPerms.js');
const { sendAction, sendError } = require('../utils/ui.js');
const { canonical } = require('../utils/commandToggle.js');
const { enableInGuild } = require('../utils/commandToggle.js');

module.exports = {
  name: 'enablecommand',
  aliases: ['ec'],
  description: 'Enable a command in this server or channel',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) return sendError(message, 'Missing Permission', 'You need Manage Server permission.');
    const raw = args[0];
    let rest = [...args];
    if (raw && ['enablecommand', 'ec'].includes(raw.toLowerCase())) rest = args.slice(1);
    const cmdRaw = rest.shift();
    if (!cmdRaw) return sendError(message, 'Invalid Usage', 'Usage: `enablecommand <command> [#channel]`');
    const cmdName = canonical(client, cmdRaw);
    const cmd = client.prefixCommands.get(cmdName.toLowerCase()) || client.prefixCommands.get(cmdRaw?.toLowerCase());
    if (!cmd) return sendError(message, 'Not Found', `Command \`${cmdRaw}\` does not exist.`);

    let channelId = null;
    const chanArg = rest[0];
    if (chanArg) {
      const chan = message.mentions.channels.first() || message.guild.channels.cache.get(chanArg) || message.guild.channels.cache.find(c => c.name === chanArg.replace(/^#/, ''));
      if (!chan) return sendError(message, 'Invalid Channel', `Channel \`${chanArg}\` not found.`);
      channelId = chan.id;
    }
    enableInGuild(message.guild.id, channelId, cmd.name);
    const where = channelId ? `in <#${channelId}>` : 'across this server';
    return sendAction(message, `Enabled \`${cmd.name}\` ${where}`);
  }
};
