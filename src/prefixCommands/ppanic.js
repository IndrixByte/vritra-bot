const { hasPermission } = require('../utils/checkPerms.js');
const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

const questions = [
  { q: 'What is 2+2?', options: ['3', '4', '5', '6'], correct: 1 },
  { q: 'Capital of France?', options: ['London', 'Berlin', 'Paris', 'Madrid'], correct: 2 },
  { q: 'Largest planet?', options: ['Earth', 'Jupiter', 'Saturn', 'Neptune'], correct: 1 },
  { q: '2+2*2?', options: ['6', '8', '4', '10'], correct: 0 },
  { q: 'Water formula?', options: ['CO2', 'H2O', 'O2', 'NaCl'], correct: 1 },
];

module.exports = {
  name: 'ppanic',
  aliases: ['panic'],
  description: 'Panic trivia game',
  permissions: 'ManageMessages',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageMessages')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Messages permission.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const lobbyEmbed = new EmbedBuilder()
      .setDescription('> **◈ PANIC TRIVIA**\n> React with ✓ to join! Starting in 15 seconds...\n> \n> **Players:** None yet')
      .setColor(BLURPLE);

    const msg = await message.reply({ embeds: [brandEmbed(lobbyEmbed, client)] }).catch(() => {});
    await msg.react('✓');

    const players = new Set();
    const filter = (reaction, user) => reaction.emoji.name === '✓' && !user.bot;
    const collector = msg.createReactionCollector({ filter, time: 15000 });

    collector.on('collect', (reaction, user) => {
      players.add(user.id);
      const playerList = Array.from(players).map(id => `<@${id}>`).join(', ') || 'None yet';
      const updatedEmbed = new EmbedBuilder()
        .setDescription(`> **◈ PANIC TRIVIA**\n> React with ✓ to join! Starting in 15 seconds...\n> \n> **Players:** ${playerList}`)
        .setColor(BLURPLE);
      msg.edit({ embeds: [brandEmbed(updatedEmbed, client)] }).catch(() => {});
    });
    collector.on('remove', (reaction, user) => {
      players.delete(user.id);
      const playerList = Array.from(players).map(id => `<@${id}>`).join(', ') || 'None yet';
      const updatedEmbed = new EmbedBuilder()
        .setDescription(`> **◈ PANIC TRIVIA**\n> React with ✓ to join! Starting in 15 seconds...\n> \n> **Players:** ${playerList}`)
        .setColor(BLURPLE);
      msg.edit({ embeds: [brandEmbed(updatedEmbed, client)] }).catch(() => {});
    });

    collector.on('end', async () => {
      if (players.size < 2) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Enough Players**\n> Need 2+ players to start.')
          .setColor(ERROR_COLOR);
        return msg.edit({ content: '', embeds: [brandEmbed(embed, client)], components: [] });
      }

      const playerArray = Array.from(players);
      const scores = {};
      playerArray.forEach(id => scores[id] = 0);

      for (let i = 0; i < 5; i++) {
        const q = questions[Math.floor(Math.random() * questions.length)];
        
        const qEmbed = new EmbedBuilder()
          .setDescription(`> **Question ${i + 1}/5**\n> ${q.q}`)
          .setColor(BLURPLE);

        const row = new ActionRowBuilder()
          .addComponents(
            new StringSelectMenuBuilder()
              .setCustomId('ppanic_answer')
              .setPlaceholder('Select answer')
              .addOptions(q.options.map((opt, idx) => ({
                label: opt,
                value: idx.toString(),
                description: `Option ${idx + 1}`
              })))
          );

        await msg.edit({ embeds: [brandEmbed(qEmbed, client)], components: [row] });

        const answerCollector = msg.createMessageComponentCollector({ 
          componentType: ComponentType.StringSelect, 
          time: 10000 
        });

        await new Promise(resolve => {
          answerCollector.on('collect', async interaction => {
            try {
              if (!playerArray.includes(interaction.user.id)) {
                return interaction.reply({ content: '> ✗ You\'re not playing!', ephemeral: true });
              }
              const answer = parseInt(interaction.values[0]);
              if (answer === q.correct) scores[interaction.user.id]++;
              await interaction.deferUpdate();
            } catch (err) {
              console.error('Ppanic answer collector error:', err);
            }
          });
          answerCollector.on('end', resolve);
        });
      }

      const sorted = playerArray.sort((a, b) => scores[b] - scores[a]);
      const leaderboard = sorted.map((id, idx) => 
        `${idx + 1}. <@${id}> - ${scores[id]}/5`
      ).join('\n');

      const finalEmbed = new EmbedBuilder()
        .setDescription(`> **◈ PANIC TRIVIA RESULTS**\n${leaderboard}`)
        .setColor(0x5865f2);

      await msg.edit({ embeds: [brandEmbed(finalEmbed, client)], components: [] });
    });
  }
};