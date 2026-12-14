const { hasPermission } = require('../utils/checkPerms.js');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');

const ERROR_COLOR = 0xED4245;
const DARK = 0x2B2D31;

const COMMAND_TOKENS = new Set(['purge', 'clear', 'prune', 'c']);

async function sendPill(message, text, emoji = '✅') {
  const embed = new EmbedBuilder()
    .setColor(DARK)
    .setDescription(`${emoji} ${message.author}: ${text}`);
  const notice = await message.channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => null);
  if (notice) setTimeout(() => notice.delete().catch(() => {}), 3000);
  return notice;
}

module.exports = {
  name: 'purge',
  aliases: ['clear', 'prune', 'c'],
  description: 'Delete messages with filters',
  permissions: 'ManageMessages',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageMessages')) {
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Messages permission.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const rawFirst = (args[0] || '').toLowerCase();
    if (COMMAND_TOKENS.has(rawFirst) || COMMAND_TOKENS.has(rawFirst.replace(/^'/, ''))) args.shift();

    const amount = parseInt(args[0], 10) || 100;
    if (amount < 1 || amount > 100) {
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✗ **Invalid Amount**\n> Amount must be between 1 and 100.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    let filter = null;
    if (args.includes('--links')) filter = m => m.content.includes('http');
    else if (args.includes('--images')) filter = m => m.attachments.size > 0 || m.embeds.some(e => e.type === 'image');
    else if (args.includes('--user')) {
      const user = await resolveUser(client, message.guild, args[args.indexOf('--user') + 1]);
      if (user) filter = m => m.author.id === user.id;
    } else if (args.includes('bots') || args.includes('--bots')) filter = m => m.author.bot;

    await message.delete().catch(() => {});

    try {
      let toDelete;
      if (filter) {
        const fetched = await message.channel.messages.fetch({ limit: 100, before: message.id });
        toDelete = fetched.filter(filter).first(amount);
      } else {
        toDelete = await message.channel.messages.fetch({ limit: amount, before: message.id });
      }

      const size = toDelete.size ?? toDelete.length ?? 0;
      if (size === 0) {
        return sendPill(message, 'No messages to delete.', '⚠️');
      }

      const deleted = await message.channel.bulkDelete(toDelete, true);
      return sendPill(message, `Purged **${deleted.size}** message(s)`);
    } catch (error) {
      console.error('Purge error:', error);
      return sendPill(message, 'Failed to purge messages.', '⚠️');
    }
  }
};