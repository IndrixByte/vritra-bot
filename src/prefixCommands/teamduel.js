const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'teamduel',
  aliases: ['tduel'],
  description: 'Team vs Team elimination duel',
  async execute(message, args, client) {
    const teams = readJSON('./data/teams.json', {});
    const guildTeams = teams[message.guild.id] || {};
    
    const teamNames = Object.keys(guildTeams);
    if (teamNames.length < 2) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Enough Teams**\n> Need at least 2 teams.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const team1Name = args[0];
    const team2Name = args[1];
    if (!team1Name || !team2Name) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Invalid Usage**\n> Usage: `teamduel <team1> <team2>`')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }
    if (!guildTeams[team1Name] || !guildTeams[team2Name]) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Found**\n> One or both teams not found.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const team1 = { ...guildTeams[team1Name], name: team1Name, hp: guildTeams[team1Name].members.length * 100 };
    const team2 = { ...guildTeams[team2Name], name: team2Name, hp: guildTeams[team2Name].members.length * 100 };

    let turn = 0;
    const log = [`> **${team1.name}** (${team1.hp} HP) vs **${team2.name}** (${team2.hp} HP)`];

    while (team1.hp > 0 && team2.hp > 0) {
      const attacker = turn % 2 === 0 ? team1 : team2;
      const defender = turn % 2 === 0 ? team2 : team1;
      
      const damage = Math.floor(Math.random() * 30) + 10;
      defender.hp -= damage;
      
      log.push(`> **${attacker.name}** deals **${damage}** damage to **${defender.name}** (${Math.max(0, defender.hp)} HP)`);
      turn++;
    }

    const winner = team1.hp > 0 ? team1 : team2;
    log.push(`> \n> ◈ **${winner.name}** wins!`);

    const embed = new EmbedBuilder()
      .setDescription(log.join('\n'))
      .setColor(BLURPLE)
      .setThumbnail(message.author.displayAvatarURL({ dynamic: true, size: 64 }));

    await message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};