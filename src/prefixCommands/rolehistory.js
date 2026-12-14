const { readJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

const ROLE_HISTORY_PATH = './data/role_history.json';

module.exports = {
  name: 'rolehistory',
  aliases: ['rh'],
  description: 'Show recent role changes for a user',
  usage: 'rolehistory [@user|id]',
  async execute(message, args, client) {
    if (!message.guild) return;

    const target = await resolveUser(client, message.guild, args[0]) || message.author;

    const history = readJSON(ROLE_HISTORY_PATH, {});
    const entries = history[message.guild.id]?.[target.id] || [];

    if (entries.length === 0) {
      return sendError(message, 'No Role History', `No recorded role changes for **${target.tag}**.`);
    }

    const lines = entries.slice(0, 10).map(e => {
      const added = e.added?.length ? `+${e.added.map(id => `<@&${id}>`).join(', ')}` : '';
      const removed = e.removed?.length ? `-${e.removed.map(id => `<@&${id}>`).join(', ')}` : '';
      return `• <t:${Math.floor(e.timestamp / 1000)}:R> ${[added, removed].filter(Boolean).join(' | ')}`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`Role History — ${target.tag}`)
      .setDescription(lines.join('\n').slice(0, 4000))
      .setColor(COLORS.blurple);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};