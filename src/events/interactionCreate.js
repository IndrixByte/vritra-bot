const { getTrial, addVote, endTrial, checkTrialResult, getVoteCounts, getJuryConfig } = require('../utils/jury.js');
const { COLORS, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
  name: 'interactionCreate',
  async execute(interaction) {
    if (!interaction.isButton()) return;
    if (!interaction.customId.startsWith('jury_')) return;

    const parts = interaction.customId.split('_');
    const vote = parts[1];
    const trialId = parts.slice(2).join('_');
    const guildId = interaction.guild?.id;
    if (!guildId || !trialId) return;

    let trial = getTrial(guildId, trialId);
    if (!trial) {
      return interaction.reply({ content: 'Trial not found.', ephemeral: true });
    }

    if (trial.status !== 'active') {
      return interaction.reply({ content: 'This trial has already ended.', ephemeral: true });
    }

    if (trial.expiresAt < Date.now()) {
      endTrial(guildId, trialId, checkTrialResult(trial, getJuryConfig(guildId).threshold));
      return interaction.reply({ content: 'This trial has expired.', ephemeral: true });
    }

    if (interaction.user.id === trial.targetId) {
      return interaction.reply({ content: 'You cannot vote on your own trial.', ephemeral: true });
    }

    const config = getJuryConfig(guildId);
    if (config.voterRoleId) {
      const member = interaction.member;
      if (!member.roles.cache.has(config.voterRoleId)) {
        const role = interaction.guild.roles.cache.get(config.voterRoleId);
        return interaction.reply({
          content: `You need the ${role ? role.toString() : `<@&${config.voterRoleId}>`} role to vote on jury trials.`,
          ephemeral: true
        });
      }
    }

    const success = addVote(guildId, trialId, interaction.user.id, vote);
    if (!success) {
      return interaction.reply({ content: 'You have already voted.', ephemeral: true });
    }

    trial = getTrial(guildId, trialId);
    const counts = getVoteCounts(trial);

    const embed = new EmbedBuilder()
      .setTitle('∞ Jury Trial')
      .setColor(COLORS.gold)
      .setDescription(`Trial for <@${trial.targetId}> (${trial.targetId})`)
      .addFields(
        { name: 'Reason', value: trial.reason, inline: false },
        { name: 'Status', value: '◷ In Progress', inline: true },
        { name: '∞ Guilty', value: counts.guilty.toString(), inline: true },
        { name: '⊟ Innocent', value: counts.innocent.toString(), inline: true },
        { name: 'Total Votes', value: counts.total.toString(), inline: true },
        { name: 'Expires', value: `<t:${Math.floor(trial.expiresAt / 1000)}:R>`, inline: true }
      )
      .setTimestamp();

    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`jury_guilty_${trialId}`)
          .setLabel('∞ Guilty')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`jury_innocent_${trialId}`)
          .setLabel('⊟ Innocent')
          .setStyle(ButtonStyle.Success)
      );

    await interaction.update({ embeds: [brandEmbed(embed, interaction.client)], components: [row] });
  }
};