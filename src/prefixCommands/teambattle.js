const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'teambattle',
  aliases: ['tbattle'],
  description: 'Team battle royale - last team standing',
  async execute(message, args, client) {
    const teams = readJSON('./data/teams.json', {});
    const guildTeams = teams[message.guild.id] || {};
    
    const teamNames = Object.keys(guildTeams);
    if (teamNames.length < 2) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Enough Teams**\n> Need at least 2 teams.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const battleTeams = teamNames.map(name => ({
      name,
      members: [...guildTeams[name].members],
      hp: guildTeams[name].members.length * 100,
      alive: true
    }));

    const log = ['> **TEAM BATTLE ROYALE START**'];
    let round = 1;

    while (battleTeams.filter(t => t.alive).length > 1) {
      log.push(`> \n> **Round ${round}**`);
      const aliveTeams = battleTeams.filter(t => t.alive);
      
      for (const team of aliveTeams) {
        if (!team.alive) continue;
        const targets = aliveTeams.filter(t => t !== team && t.alive);
        if (targets.length === 0) break;
        
        const target = targets[Math.floor(Math.random() * targets.length)];
        const damage = Math.floor(Math.random() * 40) + 15;
        target.hp -= damage;
        
        log.push(`> **${team.name}** attacks **${target.name}** for **${damage}** (${Math.max(0, target.hp)} HP)`);
        
        if (target.hp <= 0) {
          target.alive = false;
          log.push(`> ⊟ **${target.name}** eliminated!`);
        }
      }
      round++;
      if (round > 20) break;
    }

    const winner = battleTeams.find(t => t.alive);
    log.push(`> \n> ◈ **${winner?.name || 'Nobody'}** wins the battle royale!`);

    const embed = new EmbedBuilder()
      .setDescription(log.join('\n'))
      .setColor(BLURPLE)
      .setThumbnail(message.author.displayAvatarURL({ dynamic: true, size: 64 }));

    await message.reply({ embeds: [embed] }).catch(() => {});
  }
};