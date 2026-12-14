const { readJSON } = require('../utils/storage.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const HOT_PINK = 0xff69b4;

module.exports = {
  name: 'teamship',
  aliases: ['tship'],
  description: 'Generate team ship compatibility image',
  async execute(message, args, client) {
    const teams = readJSON('./data/teams.json', {});
    const guildTeams = teams[message.guild.id] || {};
    
    const teamNames = Object.keys(guildTeams);
    if (teamNames.length < 2) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Enough Teams**\n> Need at least 2 teams.')
        .setColor(0xED4245);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const team1Name = args[0];
    const team2Name = args[1];
    if (!team1Name || !team2Name) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Invalid Usage**\n> Usage: `teamship <team1> <team2>`')
        .setColor(0xED4245);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }
    if (!guildTeams[team1Name] || !guildTeams[team2Name]) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Found**\n> One or both teams not found.')
        .setColor(0xED4245);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const compatibility = Math.floor(Math.random() * 101);
    const hearts = '◈'.repeat(Math.ceil(compatibility / 20));

    const canvas = createCanvas(800, 400);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#2b2d31';
    ctx.fillRect(0, 0, 800, 400);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${team1Name} x ${team2Name}`, 400, 100);

    ctx.font = 'bold 72px sans-serif';
    ctx.fillStyle = compatibility > 70 ? '#ff6b6b' : compatibility > 40 ? '#ffd93d' : '#6bcb77';
    ctx.fillText(`${compatibility}% ${hearts}`, 400, 200);

    ctx.font = '24px sans-serif';
    ctx.fillStyle = '#aaaaaa';
    const desc = compatibility > 70 ? 'Perfect match!' : compatibility > 40 ? 'Good compatibility' : 'Needs work';
    ctx.fillText(desc, 400, 260);

    const team1Members = guildTeams[team1Name].members.slice(0, 5);
    const team2Members = guildTeams[team2Name].members.slice(0, 5);
    
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#cccccc';
    ctx.textAlign = 'left';
    ctx.fillText(`${team1Name}: ${team1Members.map(id => `<@${id}>`).join(', ')}`, 50, 320);
    ctx.textAlign = 'right';
    ctx.fillText(`${team2Name}: ${team2Members.map(id => `<@${id}>`).join(', ')}`, 750, 320);

    const buffer = canvas.toBuffer('image/png');
    const attachment = new AttachmentBuilder(buffer, { name: 'teamship.png' });

    const embed = new EmbedBuilder()
      .setDescription(`> **${team1Name} x ${team2Name}**\n> Compatibility: **${compatibility}%** ${hearts}`)
      .setColor(HOT_PINK)
      .setThumbnail(message.author.displayAvatarURL({ dynamic: true, size: 64 }))
      .setImage('attachment://teamship.png');

    await message.reply({ embeds: [brandEmbed(embed, client)], files: [attachment] }).catch(() => {});
  }
};