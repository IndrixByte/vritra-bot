const { readJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const { resolveUser } = require('../utils/resolve.js');

const TZ_PATH = './data/timezones.json';

module.exports = {
  name: 'time',
  aliases: ['clock'],
  description: 'Show current time for yourself or a mentioned user',
  usage: 'time [@user]',
  async execute(message, args, client) {
    const target = (await resolveUser(client, message.guild, args.join(' '))) || message.author;
    const tzData = readJSON(TZ_PATH, {});
    const zone = tzData[target.id] || 'UTC';

    const now = new Date();
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(now);

    const embed = new EmbedBuilder()
      .setDescription(`> ◷ **Current Time (${target.tag})**\n> **${formatted}** (\`${zone}\`)`)
      .setColor(COLORS.blurple);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};