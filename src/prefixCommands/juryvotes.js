const { getActiveTrial, getTrial, getTrialHistory, getVoteCounts, checkTrialResult, getJuryConfig } = require('../utils/jury.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'juryvotes',
  aliases: ['jvotes', 'trialvotes'],
  description: 'Show vote breakdown for current or last trial',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'Only Administrators can view jury vote breakdowns.');
    }
    const guildId = message.guild.id;

    let trial = getActiveTrial(guildId);
    let trialId = null;

    if (args[0]) {
      trialId = args[0];
      trial = getTrial(guildId, trialId);
    }

    if (!trial) {
      const history = getTrialHistory(guildId, 1);
      if (history.length > 0) {
        trial = history[0];
        trialId = trial.trialId;
      } else {
        return sendError(message, 'No Trials Found', 'No active or recent trials found.');
      }
    }

    const counts = getVoteCounts(trial);
    const config = getJuryConfig(guildId);
    const result = trial.status === 'active' ? 'In Progress' : checkTrialResult(trial, config.threshold);

    const guiltyUsers = await Promise.all(
      trial.votes.guilty.map(async (id) => {
        const user = await client.users.fetch(id).catch(() => ({ id, tag: 'Unknown' }));
        return user.tag;
      })
    );

    const innocentUsers = await Promise.all(
      trial.votes.innocent.map(async (id) => {
        const user = await client.users.fetch(id).catch(() => ({ id, tag: 'Unknown' }));
        return user.tag;
      })
    );

    const target = await client.users.fetch(trial.targetId).catch(() => ({ id: trial.targetId, tag: 'Unknown' }));
    const initiator = await client.users.fetch(trial.initiatorId).catch(() => ({ id: trial.initiatorId, tag: 'Unknown' }));

    const color = trial.status === 'active' ? COLORS.blurple : (result === 'guilty' ? COLORS.deepRed : COLORS.gold);

    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription(`> **∞ Trial Votes ${trialId ? `(\`${trialId}\`)` : ''}**`)
      .setColor(color)
      .addFields(
        { name: 'Defendant', value: `${target.tag} (${target.id})`, inline: true },
        { name: 'Initiated By', value: `${initiator.tag}`, inline: true },
        { name: 'Status', value: trial.status === 'active' ? '◷ In Progress' : result.toUpperCase(), inline: true },
        { name: 'Reason', value: trial.reason, inline: false },
        { name: `∞ Guilty (${counts.guilty})`, value: guiltyUsers.length > 0 ? guiltyUsers.join(', ') : 'None', inline: true },
        { name: `⊟ Innocent (${counts.innocent})`, value: innocentUsers.length > 0 ? innocentUsers.join(', ') : 'None', inline: true },
        { name: 'Total Votes', value: counts.total.toString(), inline: true }
      );

    if (trial.status === 'active') {
      embed.addFields({ name: 'Expires', value: `<t:${Math.floor(trial.expiresAt / 1000)}:R>`, inline: true });
    } else if (trial.endedAt) {
      embed.addFields({ name: 'Ended', value: `<t:${Math.floor(trial.endedAt / 1000)}:R>`, inline: true });
    }

    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};