const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'guardconfig',
  aliases: ['gconfig'],
  description: 'Configure image guard settings',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Guild permission.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const subcommand = args[0]?.toLowerCase();
    const config = readJSON('./data/guard_config.json', {});
    const guildConfig = config[message.guild.id] || { threshold: 0.85, action: 'delete', logChannel: null };

    if (!subcommand || subcommand === 'show' || subcommand === 'status') {
      const channel = guildConfig.logChannel ? message.guild.channels.cache.get(guildConfig.logChannel) : null;
      const embed = new EmbedBuilder()
        .setDescription('> **Guard Configuration**')
        .setColor(BLURPLE)
        .addFields(
          { name: 'Similarity Threshold', value: `${(guildConfig.threshold * 100).toFixed(0)}%`, inline: true },
          { name: 'Action', value: guildConfig.action, inline: true },
          { name: 'Log Channel', value: channel ? channel.toString() : 'Not set', inline: true }
        );
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'threshold') {
      const threshold = parseFloat(args[1]);
      if (isNaN(threshold) || threshold < 0 || threshold > 1) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Value**\n> Usage: `guardconfig threshold <0-1>` (e.g., 0.85 for 85%)')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      guildConfig.threshold = threshold;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/guard_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Threshold Updated**\n> Set similarity threshold to ${(threshold * 100).toFixed(0)}%`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'action') {
      const action = args[1]?.toLowerCase();
      if (!['delete', 'warn', 'log'].includes(action)) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Action**\n> Usage: `guardconfig action <delete|warn|log>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      guildConfig.action = action;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/guard_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Action Updated**\n> Set action to ${action}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'logchannel' || subcommand === 'log') {
      const channel = message.mentions.channels.first() || message.guild.channels.cache.get(args[1]);
      if (!channel) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `guardconfig logchannel <#channel>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      guildConfig.logChannel = channel.id;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/guard_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Log Channel Set**\n> Guard logs will be sent to ${channel}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'disable' || subcommand === 'reset') {
      delete config[message.guild.id];
      writeJSON('./data/guard_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **Guard Disabled**\n> Image guard has been disabled for this server.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** show, threshold <0-1>, action <delete|warn|log>, logchannel <#channel>, disable')
      .setColor(BLURPLE);
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};