const { hasPermission } = require('../utils/checkPerms.js');
const { getSkullboardConfig, addSkull, SKULL_EMOJI } = require('../utils/skullboard.js');
const { EmbedBuilder } = require('discord.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'skullsync',
  aliases: ['sbscan'],
  description: 'Scan recent messages for skull reactions and update the skullboard',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Server permission to use this command.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const guildId = message.guild.id;
    const config = getSkullboardConfig(guildId);
    
    if (!config.channelId) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Not Configured**\n> Skullboard is not configured. Use `skullboard set <#channel>` first.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const limit = Math.min(parseInt(args[0]) || 100, 500);
    const channel = message.mentions.channels.first() || message.channel;

    const statusMsg = await message.reply(`> Scanning last ${limit} messages in ${channel}...`).catch(() => {});

    let scanned = 0;
    let added = 0;
    let errors = 0;

    try {
      const messages = await channel.messages.fetch({ limit });
      
      for (const msg of messages.values()) {
        scanned++;
        
        try {
          const skullReaction = msg.reactions.cache.find(r => 
            r.emoji.name === SKULL_EMOJI || r.emoji.id === SKULL_EMOJI
          );
          
          if (skullReaction && skullReaction.count >= config.threshold) {
            const userData = addSkull(guildId, msg.author.id, msg.id, msg.channel.id);
            if (userData) added++;
          }
        } catch (error) {
          errors++;
        }
      }

      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Scan Complete**\n> Scanned: ${scanned} messages\n> Added/Updated: ${added} skull entries\n> Errors: ${errors}`)
        .setColor(BLURPLE);
      await statusMsg.edit({ content: '', embeds: [embed] });
    } catch (error) {
      console.error('Skullsync error:', error);
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Scan Failed**\n> Failed to scan messages.')
        .setColor(ERROR_COLOR);
      await statusMsg.edit({ content: '', embeds: [embed] });
    }
  }
};