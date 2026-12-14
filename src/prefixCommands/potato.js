const { COLORS, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const { resolveUser } = require('../utils/resolve.js');

const QUIPS = [
  'baked to perfection',
  'mashed with extra butter',
  'launched at supersonic speed',
  'lightly salted and judgmental',
  'certified organic chaos'
];

module.exports = {
  name: 'potato',
  aliases: ['spud'],
  description: 'Throw a potato at someone',
  usage: 'potato [@user]',
  async execute(message, args, client) {
    const target = (await resolveUser(client, message.guild, args.join(' '))) || message.author;
    const quip = QUIPS[Math.floor(Math.random() * QUIPS.length)];
    const text = target.id === message.author.id
      ? `> 🥔 **${message.author.username}** summoned a potato (${quip}).`
      : `> 🥔 **${message.author.username}** threw a potato (${quip}) at **${target.username}**!`;

    const embed = new EmbedBuilder()
      .setDescription(text)
      .setColor(COLORS.gold);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};