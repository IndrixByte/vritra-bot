const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const QUOTELINK_PATH = './data/quotelink_config.json';

module.exports = {
  name: 'quotelink',
  aliases: ['ql'],
  description: 'Toggle automatic quote previews for message links',
  usage: 'quotelink <on|off|status>',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Guild permission.');
    }

    const data = readJSON(QUOTELINK_PATH, {});
    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'status') {
      const enabled = data[message.guild.id]?.enabled ?? false;
      return message.reply({
        embeds: [brandEmbed(new EmbedBuilder().setDescription(`> **Message Link Quotes**\n> Status: ${enabled ? '✓ Enabled' : '✗ Disabled'}`).setColor(COLORS.blurple), client)]
      }).catch(() => {});
    }

    if (sub === 'on' || sub === 'enable') {
      data[message.guild.id] = { enabled: true };
      writeJSON(QUOTELINK_PATH, data);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Message Link Quotes Enabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    if (sub === 'off' || sub === 'disable') {
      data[message.guild.id] = { enabled: false };
      writeJSON(QUOTELINK_PATH, data);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ✓ **Message Link Quotes Disabled**').setColor(COLORS.blurple), client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Usage: `\'ql <on|off|status>`');
  }
};
