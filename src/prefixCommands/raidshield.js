const { hasPermission } = require('../utils/checkPerms.js');
const raidShield = require('../services/raidShieldService.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'raidshield',
  aliases: ['raid'],
  description: 'Configure automatic join-spike raid protection',
  usage: 'raidshield <on|off|status|unlock|limit <count> <sec>|age <days>|action <kick|timeout|alert>>',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'status') {
      const cfg = raidShield.getGuildConfig(message.guild.id);
      const locked = raidShield.isLockdownActive(message.guild.id);
      const embed = new EmbedBuilder()
        .setTitle('⛨ Raid Shield Status')
        .setColor(cfg.enabled ? COLORS.blurple : COLORS.darkGray)
        .addFields(
          { name: 'Status', value: cfg.enabled ? '✓ Enabled' : '✗ Disabled', inline: true },
          { name: 'Lockdown', value: locked ? '🔒 Active' : 'Inactive', inline: true },
          { name: 'Trigger', value: `${cfg.threshold} joins / ${cfg.windowMs / 1000}s`, inline: true },
          { name: 'Min Account Age', value: `${cfg.minAccountAgeDays} day(s)`, inline: true },
          { name: 'Action', value: cfg.action, inline: true }
        );
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'on' || sub === 'enable') {
      raidShield.setGuildConfig(message.guild.id, { enabled: true });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Raid Shield Enabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'off' || sub === 'disable') {
      raidShield.setGuildConfig(message.guild.id, { enabled: false });
      raidShield.endLockdown(message.guild.id);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Raid Shield Disabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'unlock') {
      raidShield.endLockdown(message.guild.id);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Lockdown Ended**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'limit') {
      const count = parseInt(args[1], 10);
      const sec = parseInt(args[2] || '15', 10);
      if (isNaN(count) || count < 3 || count > 50 || isNaN(sec) || sec < 5 || sec > 120) {
        return sendError(message, 'Invalid Limit', 'Usage: `\'raid limit <3-50> <5-120s>`');
      }
      raidShield.setGuildConfig(message.guild.id, { threshold: count, windowMs: sec * 1000 });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Trigger Updated**\n> **${count}** joins in **${sec}s**.`).setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'age') {
      const days = parseInt(args[1], 10);
      if (isNaN(days) || days < 0 || days > 90) {
        return sendError(message, 'Invalid Age', 'Usage: `\'raid age <0-90>` (days)');
      }
      raidShield.setGuildConfig(message.guild.id, { minAccountAgeDays: days });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Min Account Age Updated**\n> Flagging accounts under **${days}** day(s) during raids.`).setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'action') {
      const action = args[1]?.toLowerCase();
      if (!['kick', 'timeout', 'alert'].includes(action)) {
        return sendError(message, 'Invalid Action', 'Usage: `\'raid action <kick|timeout|alert>`');
      }
      raidShield.setGuildConfig(message.guild.id, { action });
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Action Updated**\n> Raid action set to **${action}**.`).setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Use `\'raid <on|off|status|unlock|limit|age|action>`');
  }
};
