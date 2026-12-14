const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const BAN_CONFIG_PATH = './data/ban_config.json';

module.exports = {
  name: 'banconfig',
  aliases: ['bconfig'],
  description: 'Configure default ban behavior',
  usage: 'banconfig <show|deletedays <0-7>|dm <on|off>>',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const config = readJSON(BAN_CONFIG_PATH, {});
    const guildCfg = config[message.guild.id] || { deleteDays: 0, dmUser: true };
    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'show') {
      const embed = new EmbedBuilder()
        .setTitle('Ban Configuration')
        .setColor(COLORS.blurple)
        .addFields(
          { name: 'Delete Message Days', value: `${guildCfg.deleteDays} day(s)`, inline: true },
          { name: 'DM on Ban', value: guildCfg.dmUser ? 'Enabled' : 'Disabled', inline: true }
        );
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'deletedays' || sub === 'days') {
      const days = parseInt(args[1], 10);
      if (isNaN(days) || days < 0 || days > 7) {
        return sendError(message, 'Invalid Value', 'Usage: `banconfig deletedays <0-7>`');
      }
      guildCfg.deleteDays = days;
      config[message.guild.id] = guildCfg;
      writeJSON(BAN_CONFIG_PATH, config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Ban Config Updated**\n> Message delete days set to **${days}**.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'dm') {
      const val = args[1]?.toLowerCase();
      if (!['on', 'off'].includes(val)) {
        return sendError(message, 'Invalid Value', 'Usage: `banconfig dm <on|off>`');
      }
      guildCfg.dmUser = val === 'on';
      config[message.guild.id] = guildCfg;
      writeJSON(BAN_CONFIG_PATH, config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Ban Config Updated**\n> DM on ban set to **${val}**.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Usage: `banconfig <show|deletedays <0-7>|dm <on|off>>`');
  }
};