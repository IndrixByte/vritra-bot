const { readJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');

const CONFIG_PATH = './data/forumlog.json';

module.exports = {
  name: 'threadDelete',
  async execute(thread) {
    if (!thread.guild || thread.partial) return;
    
    const config = readJSON(CONFIG_PATH, {});
    const guildConfig = config[thread.guild.id];
    if (!guildConfig?.forums) return;
    
    const parentId = thread.parentId;
    if (!parentId || !guildConfig.forums[parentId]) return;
    
    const logChannelId = guildConfig.forums[parentId];
    const logChannel = thread.guild.channels.cache.get(logChannelId);
    if (!logChannel) return;
    
    let executor = null;
    try {
      const auditLogs = await thread.guild.fetchAuditLogs({
        type: 12,
        limit: 1
      });
      const entry = auditLogs.entries.first();
      if (entry && entry.target.id === thread.id && Date.now() - entry.createdTimestamp < 5000) {
        executor = entry.executor;
      }
    } catch (error) {
      console.error('Thread delete audit log fetch error:', error);
    }
    
    const cachedMessages = thread.messages.cache;
    const images = [];
    for (const msg of cachedMessages.values()) {
      for (const attachment of msg.attachments.values()) {
        if (attachment.contentType?.startsWith('image/')) {
          images.push(attachment.url);
        }
      }
    }
    
    const embed = new EmbedBuilder()
      .setTitle('Forum Thread Deleted')
      .setColor(0xa83232)
      .addFields(
        { name: 'Thread', value: thread.name, inline: true },
        { name: 'Forum', value: `<#${parentId}>`, inline: true },
        { name: 'Owner', value: thread.ownerId ? `<@${thread.ownerId}>` : 'Unknown', inline: true },
        { name: 'Deleted By', value: executor ? `${executor.tag} (${executor.id})` : 'Unknown', inline: true },
        { name: 'Message Count', value: thread.messageCount?.toString() || '0', inline: true },
        { name: 'Created', value: thread.createdAt ? `<t:${Math.floor(thread.createdTimestamp / 1000)}:F>` : 'Unknown', inline: true }
      )
      .setTimestamp()
      .setFooter({ text: `Thread ID: ${thread.id}` });
    
    if (images.length > 0) {
      embed.setImage(images[0]);
      if (images.length > 1) {
        embed.addFields({ name: 'Cached Images', value: images.slice(0, 10).map((url, i) => `${i + 1}. ${url}`).join('\n'), inline: false });
      }
    }
    
    await logChannel.send({ embeds: [embed] }).catch(() => {});
  }
};