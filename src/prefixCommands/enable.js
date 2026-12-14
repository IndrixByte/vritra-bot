const { isOwner } = require('../utils/owner.js');
const { sendAction, sendError } = require('../utils/ui.js');
const { canonical } = require('../utils/commandToggle.js');
const { enableGlobal } = require('../utils/commandToggle.js');

module.exports = {
  name: 'enable',
  aliases: [],
  description: 'Globally enable a prefix command (owner only)',
  ownerOnly: true,
  async execute(message, args, client) {
    if (!isOwner(message.author.id)) return;
    const raw = args[0];
    if (!raw) return;
    const cmdName = canonical(client, raw);
    const cmd = client.prefixCommands.get(cmdName.toLowerCase()) || client.prefixCommands.get(raw.toLowerCase());
    if (!cmd) return sendError(message, 'Not Found', `Command \`${raw}\` does not exist.`);
    enableGlobal(cmd.name);
    return sendAction(message, `Globally enabled \`${cmd.name}\``);
  }
};
