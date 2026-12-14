const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'servertag',
  aliases: ['stag', 'tag'],
  description: 'Server tag system',
  async execute(message, args, client) {
    const subcommand = args[0]?.toLowerCase();
    const tags = readJSON('./data/server_tags.json', {});
    const guildTags = tags[message.guild.id] || {};

    if (!subcommand || subcommand === 'list') {
      if (Object.keys(guildTags).length === 0) {
        const embed = new EmbedBuilder()
          .setDescription('> No server tags set.')
          .setColor(BLURPLE);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      const list = Object.entries(guildTags).map(([name, data]) => 
        `\`${name}\` - ${data.content.substring(0, 50)}... (by <@${data.author}>)`
      ).join('\n');
      const embed = new EmbedBuilder()
        .setDescription(`> **Server Tags:**\n${list}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'get') {
      const name = args[1];
      if (!name) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `servertag get <name>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      const tag = guildTags[name];
      if (!tag) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Found**\n> Tag not found.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      
      const embed = new EmbedBuilder()
        .setDescription(`> **Tag: ${name}**\n${tag.content}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'create') {
      const name = args[1];
      const content = args.slice(2).join(' ');
      if (!name || !content) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `servertag create <name> <content>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      if (guildTags[name]) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Already Exists**\n> Tag already exists.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      guildTags[name] = { content, author: message.author.id, createdAt: Date.now() };
      tags[message.guild.id] = guildTags;
      writeJSON('./data/server_tags.json', tags);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Tag Created**\n> Created tag "${name}"`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'delete') {
      const name = args[1];
      if (!name) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `servertag delete <name>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      if (!guildTags[name]) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Found**\n> Tag not found.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      delete guildTags[name];
      tags[message.guild.id] = guildTags;
      writeJSON('./data/server_tags.json', tags);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Tag Deleted**\n> Deleted tag "${name}"`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** create, get, delete, list')
      .setColor(BLURPLE);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};