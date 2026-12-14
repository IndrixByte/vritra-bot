const { hasPermission } = require('../utils/checkPerms.js');
const { sendAction, sendError } = require('../utils/ui.js');
const { canonical } = require('../utils/commandToggle.js');
const { disableInGuild } = require('../utils/commandToggle.js');

module.exports = {
  name: 'disablecommand',
  aliases: ['dc'],
  description: 'Disable a command in this server or channel',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) return sendError(message, 'Missing Permission', 'You need Manage Server permission.');
    const raw = args[0];
    // strip command name if provided as first arg
    let rest = [...args];
    if (raw && ['disablecommand', 'dc'].includes(raw.toLowerCase())) rest = args.slice(1);
    const cmdRaw = rest.shift();
    if (!cmdRaw) return sendError(message, 'Invalid Usage', 'Usage: `disablecommand <command> [#channel]`');
    const cmdName = canonical(client, cmdRaw);
    const cmd = client.prefixCommands.get(cmdName.toLowerCase()) || client.prefixCommands.get(cmdRaw?.toLowerCase());
    if (!cmd) return sendError(message, 'Not Found', `Command \`${cmdRaw}\` does not exist.`);
    if (cmd.name === 'enable' || cmd.name === 'disable' || cmd.name === 'enablecommand' || cmd.name === 'disablecommand') return sendError(message, 'Forbidden', 'Cannot disable this command.');

    let channelId = null;
    const chanArg = rest[0];
    if (chanArg) {
      const chan = message.mentions.channels.first() || message.guild.channels.cache.get(chanArg) || message.guild.channels.cache.find(c => c.name === chanArg.replace(/^#/, ''));
      if (!chan) return sendError(message, 'Invalid Channel', `Channel \`${chanArg}\` not found.`);
      channelId = chan.id;
    }
    disableInGuild(message.guild.id, channelId, cmd.name);
    const where = channelId ? `in <#${channelId}>` : 'across this server';
    return sendAction(message, `Disabled \`${cmd.name}\` ${where}`);
  }
};
