const fs = require('fs');
const guardUtil = require('../utils/guard.js');
const { COLORS } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'messageCreate',
  async execute(message) {
    if (message.author.bot || !message.guild) return;
    if (message.attachments.size === 0) return;

    const { guards } = guardUtil.loadGuards(message.guild.id);
    if (guards.length === 0) return;

    const guildConfig = guardUtil.getGuildGuardConfig(message.guild.id);
    const action = guildConfig.action || 'delete';

    for (const attachment of message.attachments.values()) {
      if (!attachment.contentType?.startsWith('image/')) continue;

      let tempPath = null;
      try {
        tempPath = await guardUtil.downloadToTemp(attachment.url);
        const match = await guardUtil.checkImageAgainstGuards(tempPath, message.guild.id);

        if (match) {
          if (action === 'delete') {
            await message.delete().catch(() => {});
          }

          if (action === 'delete' || action === 'warn') {
            const warningEmbed = new EmbedBuilder()
              .setTitle('⚠︎ Image Blocked by Guard System')
              .setColor(COLORS.deepRed)
              .setDescription(
                `Your image matched a guarded image (${match.matchType}, region: ${match.region}, distance: ${match.distance}).`
              )
              .addFields(
                { name: 'Guard ID', value: match.guard.id, inline: true },
                { name: 'Match Type', value: match.matchType, inline: true },
                { name: 'Hamming Distance', value: match.distance.toString(), inline: true },
                { name: 'Reason', value: match.guard.reason || 'No reason provided', inline: false }
              )
              .setFooter({ text: `Guard System • ${message.guild.name}` })
              .setTimestamp();

            await message.channel.send({ embeds: [warningEmbed] }).then(m => {
              setTimeout(() => m.delete().catch(() => {}), 10000);
            }).catch(() => {});
          }

          let logChannel = guildConfig.logChannel
            ? message.guild.channels.cache.get(guildConfig.logChannel)
            : null;
          if (!logChannel) {
            logChannel = message.guild.channels.cache.find(c =>
              c.name === 'mod-log' || c.name === 'guard-log' || c.name === 'audit-log'
            );
          }

          if (logChannel) {
            const logEmbed = new EmbedBuilder()
              .setTitle(`Guard Image ${action === 'delete' ? 'Blocked' : 'Flagged'}`)
              .setColor(COLORS.deepRed)
              .addFields(
                { name: 'User', value: `${message.author.tag} (${message.author.id})`, inline: true },
                { name: 'Channel', value: `${message.channel}`, inline: true },
                { name: 'Action', value: action, inline: true },
                { name: 'Guard ID', value: match.guard.id, inline: true },
                { name: 'Match Type', value: `${match.matchType} (${match.region})`, inline: true },
                { name: 'Distance', value: match.distance.toString(), inline: true },
                { name: 'Reason', value: match.guard.reason || 'None', inline: false }
              )
              .setThumbnail(attachment.url)
              .setTimestamp();
            await logChannel.send({ embeds: [logEmbed] }).catch(() => {});
          }

          break;
        }
      } catch (error) {
        console.error('Guard image check error:', error);
      } finally {
        if (tempPath && fs.existsSync(tempPath)) {
          fs.unlink(tempPath, () => {});
        }
      }
    }
  }
};
