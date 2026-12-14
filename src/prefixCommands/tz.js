const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const { resolveUser } = require('../utils/resolve.js');

const TZ_PATH = './data/timezones.json';

function isValidTimeZone(tz) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  name: 'tz',
  aliases: ['timezone'],
  description: 'Set or view your timezone (IANA format, e.g. Asia/Kolkata)',
  usage: 'tz <set <Zone>|show [@user]>',
  async execute(message, args, client) {
    const data = readJSON(TZ_PATH, {});
    const sub = args[0]?.toLowerCase();

    if (sub === 'set') {
      const zone = args[1];
      if (!zone || !isValidTimeZone(zone)) {
        return sendError(message, 'Invalid Timezone', 'Provide a valid IANA timezone like `Asia/Kolkata`, `America/New_York`, or `UTC`.');
      }
      data[message.author.id] = zone;
      writeJSON(TZ_PATH, data);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Timezone Saved**\n> Your timezone is now \`${zone}\`.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const target = (await resolveUser(client, message.guild, args.slice(1).join(' '))) || message.author;
    const zone = data[target.id] || 'UTC';
    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription(`> **Timezone for ${target.tag}**\n> \`${zone}\``)
      .setColor(COLORS.blurple);
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};