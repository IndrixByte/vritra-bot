const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

const CONFIG_PATH = './data/forumlog.json';

module.exports = {
  name: 'forumlog',
  aliases: ['fl'],
  description: 'Configure forum thread logging',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Guild Only**\n> This command can only be used in a server.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }
    
    if (!hasPermission(message, 'Administrator')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Administrator permission to use this command.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const subcommand = args[0]?.toLowerCase();
    const guildId = message.guild.id;
    const config = readJSON(CONFIG_PATH, {});
    const guildConfig = config[guildId] || {};

    switch (subcommand) {
      case 'set': {
        const forumChannel = message.mentions.channels.first();
        const logChannel = message.mentions.channels.last();
        
        if (!forumChannel || !logChannel) {
          const embed = new EmbedBuilder()
            .setDescription('> ✗ **Invalid Usage**\n> Usage: `forumlog set <#forum> <#log>`')
            .setColor(ERROR_COLOR);
          return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
        }
        
        if (forumChannel.type !== 15) {
          const embed = new EmbedBuilder()
            .setDescription('> ✗ **Invalid Channel**\n> The first channel must be a forum channel.')
            .setColor(ERROR_COLOR);
          return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
        }
        
        if (!guildConfig.forums) guildConfig.forums = {};
        guildConfig.forums[forumChannel.id] = logChannel.id;
        config[guildId] = guildConfig;
        writeJSON(CONFIG_PATH, config);
        
        const embed = new EmbedBuilder()
          .setDescription(`> ✓ **Forum Logging Set**\n> **${forumChannel.name}** → **${logChannel.name}**`)
          .setColor(BLURPLE);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      case 'remove':
      case 'delete':
      case 'rm': {
        const forumChannel = message.mentions.channels.first() || (args[1] && message.guild.channels.cache.get(args[1]));
        
        if (!forumChannel) {
          const embed = new EmbedBuilder()
            .setDescription('> ✗ **Invalid Usage**\n> Usage: `forumlog remove <#forum>`')
            .setColor(ERROR_COLOR);
          return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
        }
        
        if (guildConfig.forums && guildConfig.forums[forumChannel.id]) {
          delete guildConfig.forums[forumChannel.id];
          config[guildId] = guildConfig;
          writeJSON(CONFIG_PATH, config);
          const embed = new EmbedBuilder()
            .setDescription(`> ✓ **Forum Logging Removed**\n> Removed forum logging for **${forumChannel.name}**.`)
            .setColor(BLURPLE);
          return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
        }
        
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Not Configured**\n> That forum channel is not configured for logging.')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      case 'list':
      case 'ls': {
        if (!guildConfig.forums || Object.keys(guildConfig.forums).length === 0) {
          const embed = new EmbedBuilder()
            .setDescription('> No forum logging configured for this server.')
            .setColor(BLURPLE);
          return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
        }
        
        const embed = new EmbedBuilder()
          .setDescription('> **Forum Logging Configuration**')
          .setColor(BLURPLE);
        
        for (const [forumId, logId] of Object.entries(guildConfig.forums)) {
          const forum = message.guild.channels.cache.get(forumId);
          const log = message.guild.channels.cache.get(logId);
          embed.addFields({
            name: forum ? forum.name : `Unknown (${forumId})`,
            value: `Logs to: ${log ? log.toString() : `Unknown (${logId})`}`,
            inline: false
          });
        }
        
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      default: {
        const embed = new EmbedBuilder()
          .setDescription('> **Forumlog Commands**')
          .setColor(BLURPLE)
          .addFields(
            { name: '`forumlog set <#forum> <#log>`', value: 'Set up logging for a forum channel', inline: false },
            { name: '`forumlog remove <#forum>`', value: 'Remove forum logging', inline: false },
            { name: '`forumlog list`', value: 'List all configured forum logs', inline: false }
          );
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
    }
  }
};