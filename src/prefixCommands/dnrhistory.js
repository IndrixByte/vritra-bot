const { readJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const { resolveUser } = require('../utils/resolve.js');

const DNR_PATH = './data/dnr.json';

module.exports = {
  name: 'dnrhistory',
  aliases: [],
  description: "Show a user's DNR record",
  async execute(message, args, client) {
    if (!message.guild) return;

    const user = (await resolveUser(client, message.guild, args.join(' '))) || message.author;
    const data = readJSON(DNR_PATH, {});
    const entry = data[message.guild.id]?.[user.id] || null;

    if (!entry) {
      return sendError(message, 'Not Found', `${user.tag} is not on DNR.`);
    }

    const adder = client.users.cache.get(entry.addedBy) || await client.users.fetch(entry.addedBy).catch(() => null);
    const addedByTag = adder ? adder.tag : `Unknown User (${entry.addedBy})`;

    const embed = new EmbedBuilder()
      .setTitle(`⛨ DNR Record — ${user.tag}`)
      .setColor(COLORS.blurple)
      .addFields(
        { name: 'Reason', value: entry.reason || 'No reason provided', inline: true },
        { name: 'Added By', value: addedByTag, inline: true },
        { name: 'Added', value: `<t:${Math.floor(entry.timestamp / 1000)}:F>`, inline: true }
      )
      .setThumbnail(user.displayAvatarURL({ dynamic: true, size: 64 }));
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};
