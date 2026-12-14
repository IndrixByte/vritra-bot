const { EmbedBuilder } = require('discord.js');
const { readJSON } = require('../utils/storage.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;

module.exports = {
  name: 'tolist',
  aliases: ['todo', 'todolist'],
  description: 'View server todo list',
  async execute(message, args, client) {
    const todos = readJSON('./data/todos.json', {});
    const guildTodos = todos[message.guild.id] || [];

    if (guildTodos.length === 0) {
      const embed = new EmbedBuilder()
        .setDescription('> No todos in this server.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const subcommand = args[0]?.toLowerCase();

    if (subcommand === 'add') {
      const content = args.slice(1).join(' ');
      if (!content) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `tolist add <content>`')
          .setColor(0xED4245);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildTodos.push({ content, author: message.author.id, createdAt: Date.now(), done: false });
      todos[message.guild.id] = guildTodos;
      const { writeJSON } = require('../utils/storage.js');
      writeJSON('./data/todos.json', todos);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Todo Added**\n> ${content}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'done' || subcommand === 'complete') {
      const index = parseInt(args[1]) - 1;
      if (isNaN(index) || index < 0 || index >= guildTodos.length) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Index**\n> Usage: `tolist done <number>`')
          .setColor(0xED4245);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildTodos[index].done = true;
      todos[message.guild.id] = guildTodos;
      const { writeJSON } = require('../utils/storage.js');
      writeJSON('./data/todos.json', todos);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Todo Completed**\n> ${guildTodos[index].content}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'remove' || subcommand === 'delete') {
      const index = parseInt(args[1]) - 1;
      if (isNaN(index) || index < 0 || index >= guildTodos.length) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Index**\n> Usage: `tolist remove <number>`')
          .setColor(0xED4245);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      const removed = guildTodos.splice(index, 1)[0];
      todos[message.guild.id] = guildTodos;
      const { writeJSON } = require('../utils/storage.js');
      writeJSON('./data/todos.json', todos);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Todo Removed**\n> ${removed.content}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const list = guildTodos.map((t, i) => 
      `${t.done ? '✓' : '◷'} \`${i + 1}.\` ${t.content} (by <@${t.author}>)`
    ).join('\n');

    const embed = new EmbedBuilder()
      .setDescription(`> **Todo List (${guildTodos.length})**\n${list}`)
      .setColor(BLURPLE);

    await message.reply({ embeds: [embed] }).catch(() => {});
  }
};