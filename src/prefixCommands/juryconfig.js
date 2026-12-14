const { hasPermission } = require('../utils/checkPerms.js');
const {
  getJuryConfig,
  setJuryConfig,
  parseDuration,
  formatDuration,
  DEFAULT_DURATION
} = require('../utils/jury.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveRole } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

module.exports = {
  name: 'juryconfig',
  aliases: ['juryc', 'jc'],
  description: 'Configure the jury system',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission to use this command.');
    }

    const sub = (args[0] || '').trim().toLowerCase();
    const guildId = message.guild.id;
    const config = getJuryConfig(guildId);

    switch (sub) {
      case '':
      case 'show':
      case 'status': {
        const voterRole = config.voterRoleId ? message.guild.roles.cache.get(config.voterRoleId) : null;
        const embed = new EmbedBuilder()
          .setDescription('> **Jury System Configuration**')
          .setColor(COLORS.blurple)
          .addFields(
            { name: 'Status', value: config.enabled ? 'Enabled' : 'Disabled', inline: true },
            { name: 'Required Voter Role', value: voterRole ? voterRole.toString() : 'Everyone', inline: true },
            { name: 'Guilty Timeout', value: formatDuration(config.timeoutMs), inline: true },
            { name: 'Minimum Votes', value: `${config.minVotes}`, inline: true },
            { name: 'Threshold', value: `${(config.threshold * 100).toFixed(0)}%`, inline: true },
            { name: 'Voting Window', value: formatDuration(DEFAULT_DURATION), inline: true }
          );
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      case 'role':
      case 'voterrole': {
        const arg = (args[2] || '').toLowerCase();
        let voterRoleId = null;
        if (arg && arg !== 'none' && arg !== 'clear') {
          const role = await resolveRole(message.guild, args.slice(2).join(' '));
          if (!role) {
            return sendError(message, 'Invalid Role', 'Usage: `juryconfig role <@role|name|none>`');
          }
          voterRoleId = role.id;
        }
        config.voterRoleId = voterRoleId;
        setJuryConfig(guildId, config);
        return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(voterRoleId
          ? `> ✓ **Voter Role Set**\n> Only members with <@&${voterRoleId}> can vote.`
          : '> ✓ **Voter Role Cleared**\n> Everyone can vote on trials.').setColor(COLORS.blurple), client)] }).catch(() => {});
      }

      case 'timeout':
      case 'duration': {
        const timeoutMs = parseDuration(args[2]);
        if (!timeoutMs) {
          return sendError(message, 'Invalid Duration', 'Usage: `juryconfig timeout <duration>` (e.g., `10m`, `1h`, `1d`, max 28d)');
        }
        if (timeoutMs > MAX_TIMEOUT_MS) {
          return sendError(message, 'Duration Too Long', 'Maximum timeout is 28 days.');
        }
        config.timeoutMs = timeoutMs;
        setJuryConfig(guildId, config);
        return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Timeout Updated**\n> Guilty defendants are timed out for ${formatDuration(timeoutMs)}.`).setColor(COLORS.blurple), client)] }).catch(() => {});
      }

      case 'votes':
      case 'vote':
      case 'minvotes': {
        const minVotes = parseInt(args[2], 10);
        if (isNaN(minVotes) || minVotes < 1 || minVotes > 100) {
          return sendError(message, 'Invalid Value', 'Usage: `juryconfig votes <1-100>` (minimum total votes, e.g., `10`)');
        }
        config.minVotes = minVotes;
        setJuryConfig(guildId, config);
        return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Minimum Votes Updated**\n> A guilty verdict now requires at least ${minVotes} total votes.`).setColor(COLORS.blurple), client)] }).catch(() => {});
      }

      case 'threshold': {
        const threshold = parseFloat(args[2]);
        if (isNaN(threshold) || threshold <= 0 || threshold > 1) {
          return sendError(message, 'Invalid Value', 'Usage: `juryconfig threshold <0.1-1>` (e.g., 0.5 for 50%)');
        }
        config.threshold = threshold;
        setJuryConfig(guildId, config);
        return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Threshold Updated**\n> Set jury threshold to ${(threshold * 100).toFixed(0)}%`).setColor(COLORS.blurple), client)] }).catch(() => {});
      }

      case 'enable':
      case 'on': {
        config.enabled = true;
        setJuryConfig(guildId, config);
        return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Jury System Enabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
      }

      case 'disable':
      case 'off': {
        config.enabled = false;
        setJuryConfig(guildId, config);
        return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Jury System Disabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
      }

      default: {
        const embed = new EmbedBuilder()
          .setDescription('> **Subcommands:** role <@role|name|none>, timeout <10m|1h|1d>, votes <1-100>, threshold <0.1-1>, enable, disable, show')
          .setColor(COLORS.blurple);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
    }
  }
};