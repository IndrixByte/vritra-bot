const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'react',
  aliases: ['reactions', 'kwreact'],
  description: 'Manage keyword reactions',
  permissions: 'ManageMessages',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageMessages')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Messages permission.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const subcommand = args[0]?.toLowerCase();
    const reacts = readJSON('./data/reacts.json', {});
    const guildReacts = reacts[message.guild.id] || {};

    if (!subcommand || subcommand === 'list') {
      if (Object.keys(guildReacts).length === 0) {
        const embed = new EmbedBuilder()
          .setDescription('> No keyword reactions set.')
          .setColor(BLURPLE);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      const list = Object.entries(guildReacts).map(([kw, emojis]) => 
        `\`${kw}\` → ${emojis.join(' ')}`
      ).join('\n');
      const embed = new EmbedBuilder()
        .setDescription(`> **Keyword Reactions:**\n${list}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'add') {
      const keyword = args[1];
      const emojis = args.slice(2);
      if (!keyword || emojis.length === 0) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `react add <keyword> <emoji1> [emoji2]...`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildReacts[keyword.toLowerCase()] = [...(guildReacts[keyword.toLowerCase()] || []), ...emojis];
      reacts[message.guild.id] = guildReacts;
      writeJSON('./data/reacts.json', reacts);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Reactions Added**\n> Added reactions for "${keyword}": ${emojis.join(' ')}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'remove') {
      const keyword = args[1];
      if (!keyword || !guildReacts[keyword.toLowerCase()]) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Found**\n> Keyword not found.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      delete guildReacts[keyword.toLowerCase()];
      reacts[message.guild.id] = guildReacts;
      writeJSON('./data/reacts.json', reacts);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Reactions Removed**\n> Removed reactions for "${keyword}"`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** add, remove, list')
      .setColor(BLURPLE);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};