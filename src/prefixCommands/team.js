const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'team',
  aliases: ['teams'],
  description: 'Team management system',
  async execute(message, args, client) {
    const subcommand = args[0]?.toLowerCase();
    const teams = readJSON('./data/teams.json', {});
    const guildTeams = teams[message.guild.id] || {};

    if (!subcommand || subcommand === 'list') {
      if (Object.keys(guildTeams).length === 0) {
        const embed = new EmbedBuilder()
          .setDescription('> No teams in this server.')
          .setColor(BLURPLE);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      const list = Object.entries(guildTeams).map(([name, data]) => {
        const members = data.members.map(id => `<@${id}>`).join(', ') || 'None';
        return `**${name}** (${data.members.length}/5) - Leader: <@${data.leader}> - Members: ${members}`;
      }).join('\n');
      const embed = new EmbedBuilder()
        .setDescription(`> **Teams:**\n${list}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'create') {
      const name = args[1];
      if (!name) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `team create <name>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      if (guildTeams[name]) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Already Exists**\n> Team already exists.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      if (Object.values(guildTeams).some(t => t.members.includes(message.author.id))) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Already in Team**\n> You are already in a team.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      guildTeams[name] = {
        leader: message.author.id,
        members: [message.author.id],
        createdAt: Date.now()
      };
      teams[message.guild.id] = guildTeams;
      writeJSON('./data/teams.json', teams);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Team Created**\n> Created team **${name}**`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'join') {
      const name = args[1];
      if (!name) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `team join <name>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      const team = guildTeams[name];
      if (!team) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Found**\n> Team not found.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      if (team.members.length >= 5) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Team Full**\n> Team is full (max 5).')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      if (team.members.includes(message.author.id)) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Already Member**\n> Already in this team.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      if (Object.values(guildTeams).some(t => t.members.includes(message.author.id))) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Already in Team**\n> You are already in a team. Leave it first.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      team.members.push(message.author.id);
      teams[message.guild.id] = guildTeams;
      writeJSON('./data/teams.json', teams);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Joined Team**\n> Joined team **${name}**`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'leave') {
      const teamEntry = Object.entries(guildTeams).find(([_, data]) => data.members.includes(message.author.id));
      if (!teamEntry) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not in Team**\n> You are not in a team.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      const [name, team] = teamEntry;
      
      team.members = team.members.filter(id => id !== message.author.id);
      if (team.members.length === 0 || team.leader === message.author.id) {
        if (team.members.length > 0) team.leader = team.members[0];
        else delete guildTeams[name];
      }
      teams[message.guild.id] = guildTeams;
      writeJSON('./data/teams.json', teams);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Left Team**\n> Left team **${name}**`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'delete') {
      const name = args[1];
      if (!name) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `team delete <name>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      const team = guildTeams[name];
      if (!team) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Found**\n> Team not found.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      if (team.leader !== message.author.id) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **No Permission**\n> Only the leader can delete the team.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      
      delete guildTeams[name];
      teams[message.guild.id] = guildTeams;
      writeJSON('./data/teams.json', teams);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Team Deleted**\n> Deleted team **${name}**`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** create, join, leave, delete, list')
      .setColor(BLURPLE);
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};