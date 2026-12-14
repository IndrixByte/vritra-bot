const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const DM_CONFIG_PATH = './data/dm_config.json';

module.exports = {
  name: 'dmconfig',
  aliases: [],
  description: 'Configure whether moderation actions DM users',
  usage: 'dmconfig <on|off|status>',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const config = readJSON(DM_CONFIG_PATH, {});
    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'status' || sub === 'show') {
      const enabled = config[message.guild.id]?.enabled ?? true;
      const embed = new EmbedBuilder()
        .setDescription(`> **DM Notifications**\n> Status: ${enabled ? '✓ Enabled' : '✗ Disabled'}`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'on' || sub === 'enable') {
      config[message.guild.id] = { enabled: true };
      writeJSON(DM_CONFIG_PATH, config);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **DM Notifications Enabled**')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'off' || sub === 'disable') {
      config[message.guild.id] = { enabled: false };
      writeJSON(DM_CONFIG_PATH, config);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **DM Notifications Disabled**')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Usage: `dmconfig <on|off|status>`');
  }
};