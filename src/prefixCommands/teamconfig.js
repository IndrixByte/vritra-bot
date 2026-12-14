const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'teamconfig',
  aliases: ['tconfig'],
  description: 'Configure team settings',
  async execute(message, args, client) {
    const subcommand = args[0]?.toLowerCase();
    const teams = readJSON('./data/teams.json', {});
    const guildTeams = teams[message.guild.id] || {};

    if (!subcommand || subcommand === 'show' || subcommand === 'status') {
      const maxMembers = guildTeams.maxMembers || 5;
      const embed = new EmbedBuilder()
        .setDescription('> **Team Configuration**')
        .setColor(BLURPLE)
        .addFields(
          { name: 'Max Members per Team', value: maxMembers.toString(), inline: true },
          { name: 'Total Teams', value: Object.keys(guildTeams).length.toString(), inline: true }
        );
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'maxmembers' || subcommand === 'max') {
      const max = parseInt(args[1]);
      if (isNaN(max) || max < 2 || max > 25) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Value**\n> Usage: `teamconfig maxmembers <2-25>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      guildTeams.maxMembers = max;
      teams[message.guild.id] = guildTeams;
      writeJSON('./data/teams.json', teams);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Max Members Updated**\n> Set max members per team to ${max}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'reset') {
      delete teams[message.guild.id];
      writeJSON('./data/teams.json', teams);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **Configuration Reset**\n> All team data cleared.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** show, maxmembers <2-25>, reset')
      .setColor(BLURPLE);
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};