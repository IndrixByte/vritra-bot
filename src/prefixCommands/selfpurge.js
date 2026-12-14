const { readJSON } = require('../utils/storage.js');
const { isOwner } = require('../utils/owner.js');
const { sendError } = require('../utils/ui.js');
const { suppressSnipes, removeSnipesByIds } = require('../prefixCommands/snipe.js');

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_BATCHES = 5;

module.exports = {
  name: 'selfpurge',
  aliases: [],
  description: 'Delete your own recent messages',
  async execute(message, args, client) {
    if (!message.guild) {
      return sendError(message, 'Access Denied', 'Only protected users can use `selfpurge`.');
    }

    const protectedList = readJSON('./data/protected.json', {})[message.guild.id] || [];
    if (!isOwner(message.author.id) && !protectedList.includes(message.author.id)) {
      return sendError(message, 'Access Denied', 'Only protected users can use `selfpurge`.');
    }

    if (!message.channel.permissionsFor(message.client.user).has('ManageMessages')) {
      return sendError(message, 'Missing Permission', 'I need **Manage Messages** permission in this channel.');
    }

    if (args[0] === 'selfpurge' || args[0] === `'selfpurge`) args.shift();

    let amount = parseInt(args[0], 10) || 10;
    if (amount < 1) amount = 10;
    if (amount > 100) amount = 100;

    const cutoff = Date.now() - FOURTEEN_DAYS_MS;
    const targets = [];
    let before;

    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      const fetched = await message.channel.messages.fetch({ limit: 100, before }).catch(() => null);
      if (!fetched || fetched.size === 0) break;

      for (const m of fetched.values()) {
        if (m.id === message.id) continue;
        if (m.author.id !== message.author.id) continue;
        if (m.createdTimestamp <= cutoff) continue;
        targets.push(m);
        if (targets.length === amount) break;
      }

      if (targets.length === amount) break;
      before = fetched.last().id;
    }

    suppressSnipes([message.id, ...targets.map(m => m.id)]);

    const suppressIds = [message.id, ...targets.map(m => m.id)];
    suppressSnipes(suppressIds);
    removeSnipesByIds(message.channel.id, suppressIds);

    await message.delete().catch(() => {});

    if (targets.length > 0) {
      await message.channel.bulkDelete(targets, true).catch(() => {});
    }
  }
};