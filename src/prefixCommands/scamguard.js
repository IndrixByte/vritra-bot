const { hasPermission } = require('../utils/checkPerms.js');
const scamGuard = require('../services/scamGuardService.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'scamguard',
  aliases: ['sg'],
  description: 'Configure scam link and compromised-account protection',
  usage: 'scamguard <on|off|status|action <timeout|kick|delete>>',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'status') {
      const cfg = scamGuard.getGuildConfig(message.guild.id);
      const embed = new EmbedBuilder()
        .setTitle('⛨ Scam Guard Status')
        .setColor(cfg.enabled ? COLORS.blurple : COLORS.darkGray)
        .addFields(
          { name: 'Status', value: cfg.enabled ? '✓ Enabled' : '✗ Disabled', inline: true },
          { name: 'Action', value: cfg.action, inline: true },
          { name: 'Rule', value: 'Phishing links or same URL in 3+ channels within 10s', inline: false }
        );
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'on' || sub === 'enable') {
      scamGuard.setGuildConfig(message.guild.id, { enabled: true });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Scam Guard Enabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'off' || sub === 'disable') {
      scamGuard.setGuildConfig(message.guild.id, { enabled: false });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Scam Guard Disabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'action') {
      const action = args[1]?.toLowerCase();
      if (!['timeout', 'kick', 'delete'].includes(action)) {
        return sendError(message, 'Invalid Action', 'Usage: `\'scamguard action <timeout|kick|delete>`');
      }
      scamGuard.setGuildConfig(message.guild.id, { action });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Action Updated**\n> Set to **${action}**.`).setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Use `\'scamguard <on|off|status|action <timeout|kick|delete>>`');
  }
};
