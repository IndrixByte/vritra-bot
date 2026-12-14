const { hasPermission } = require('../utils/checkPerms.js');
const { getSkullboardConfig, setSkullboardConfig } = require('../utils/skullboard.js');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'skullboard',
  aliases: ['sb'],
  description: 'Configure the skullboard channel',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Server permission to use this command.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const subcommand = args[0]?.toLowerCase();
    const guildId = message.guild.id;

    if (!subcommand || subcommand === 'show' || subcommand === 'status') {
      const config = getSkullboardConfig(guildId);
      const channel = config.channelId ? message.guild.channels.cache.get(config.channelId) : null;
      const embed = new EmbedBuilder()
        .setDescription('> **Skullboard Configuration**')
        .setColor(BLURPLE)
        .addFields(
          { name: 'Channel', value: channel ? channel.toString() : 'Not set', inline: true },
          { name: 'Threshold', value: config.threshold.toString(), inline: true },
          { name: 'Emoji', value: '⊟', inline: true }
        );
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'set') {
      const channel = message.mentions.channels.first() || message.guild.channels.cache.get(args[1]);
      if (!channel) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `skullboard set <#channel>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      
      const config = getSkullboardConfig(guildId);
      config.channelId = channel.id;
      setSkullboardConfig(guildId, config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Skullboard Channel Set**\n> Set to ${channel}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'threshold') {
      const threshold = parseInt(args[1]);
      if (isNaN(threshold) || threshold < 1) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Value**\n> Usage: `skullboard threshold <number>` (minimum 1)')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      
      const config = getSkullboardConfig(guildId);
      config.threshold = threshold;
      setSkullboardConfig(guildId, config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Threshold Updated**\n> Set skullboard threshold to ${threshold}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'disable' || subcommand === 'remove') {
      const config = getSkullboardConfig(guildId);
      config.channelId = null;
      setSkullboardConfig(guildId, config);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **Skullboard Disabled**\n> Skullboard has been disabled.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** set <#channel>, threshold <number>, disable, show')
      .setColor(BLURPLE);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};