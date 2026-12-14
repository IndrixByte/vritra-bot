const { recordDeletedMessage, isSnipeSuppressed } = require('../prefixCommands/snipe.js');
const { readJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');

const CONFIG_PATH = './data/forumlog.json';
const GHOST_PINGS_MAX = 50;

const ghostPings = new Map();
const ghostWatch = new Map();

function addGhostPing(message) {
  if (!message.mentions.users.size && !message.mentions.roles.size) return;
  
  const key = message.guild.id;
  if (!ghostPings.has(key)) ghostPings.set(key, []);
  
  const guildPings = ghostPings.get(key);
  guildPings.unshift({
    authorId: message.author.id,
    authorTag: message.author.tag,
    authorAvatar: message.author.displayAvatarURL({ dynamic: true }),
    content: message.content,
    channelId: message.channel.id,
    channelName: message.channel.name,
    mentionedUsers: [...message.mentions.users.values()].map(u => ({ id: u.id, tag: u.tag })),
    mentionedRoles: [...message.mentions.roles.values()].map(r => ({ id: r.id, name: r.name })),
    timestamp: Date.now()
  });
  
  if (guildPings.length > GHOST_PINGS_MAX) {
    guildPings.pop();
  }
  
  checkGhostWatch(message.guild.id, message);
}

function checkGhostWatch(guildId, message) {
  const watches = ghostWatch.get(guildId);
  if (!watches) return;
  
  for (const [watcherId, watchedUserIds] of watches.entries()) {
    const isWatched = message.mentions.users.some(u => watchedUserIds.has(u.id));
    if (isWatched) {
      const watcher = message.client.users.cache.get(watcherId);
      if (watcher) {
        const { EmbedBuilder } = require('discord.js');
        const embed = new EmbedBuilder()
          .setTitle('👻 Ghost Ping Detected')
          .setColor(0xff69b4)
          .addFields(
            { name: 'Deleted Message Author', value: `${message.author.tag}`, inline: true },
            { name: 'Channel', value: `${message.channel}`, inline: true },
            { name: 'Content', value: message.content.slice(0, 1024) || '*No content*', inline: false }
          )
          .setTimestamp();
        
        watcher.send({ embeds: [embed] }).catch(() => {});
      }
    }
  }
}

function getGhostPings(guildId, limit = 10) {
  const pings = ghostPings.get(guildId) || [];
  return pings.slice(0, limit);
}

function addGhostWatch(guildId, watcherId, targetUserId) {
  if (!ghostWatch.has(guildId)) ghostWatch.set(guildId, new Map());
  const watches = ghostWatch.get(guildId);
  if (!watches.has(watcherId)) watches.set(watcherId, new Set());
  watches.get(watcherId).add(targetUserId);
}

function removeGhostWatch(guildId, watcherId, targetUserId) {
  const watches = ghostWatch.get(guildId);
  if (!watches) return false;
  const userWatches = watches.get(watcherId);
  if (!userWatches) return false;
  const result = userWatches.delete(targetUserId);
  if (userWatches.size === 0) watches.delete(watcherId);
  if (watches.size === 0) ghostWatch.delete(guildId);
  return result;
}

function getGhostWatches(guildId, watcherId) {
  const watches = ghostWatch.get(guildId);
  if (!watches) return [];
  return [...(watches.get(watcherId) || [])];
}

function isProtected(guildId, userId) {
  const protectedData = readJSON('./data/protected.json', {});
  const ids = protectedData[guildId] || [];
  return ids.includes(userId);
}

module.exports = {
  name: 'messageDelete',
  async execute(message) {
    if (message.partial || !message.guild || message.author?.bot) return;
    
    if (isSnipeSuppressed(message.id)) return;
    if (isProtected(message.guild.id, message.author.id)) return;
    
    await recordDeletedMessage(message);
    
    addGhostPing(message);
    
    if (message.channel.isThread() && message.channel.parent?.type === 15 && message.attachments.size > 0) {
      const config = readJSON(CONFIG_PATH, {});
      const guildConfig = config[message.guild.id];
      if (!guildConfig?.forums) return;
      
      const parentId = message.channel.parentId;
      if (!parentId || !guildConfig.forums[parentId]) return;
      
      const logChannelId = guildConfig.forums[parentId];
      const logChannel = message.guild.channels.cache.get(logChannelId);
      if (!logChannel) return;
      
      const imageAttachments = message.attachments.filter(a => a.contentType?.startsWith('image/'));
      if (imageAttachments.size === 0) return;
      
      const embed = new EmbedBuilder()
        .setTitle('Message Deleted in Forum Thread')
        .setColor(0xffaa00)
        .addFields(
          { name: 'Author', value: `${message.author.tag} (${message.author.id})`, inline: true },
          { name: 'Thread', value: `${message.channel}`, inline: true },
          { name: 'Forum', value: `<#${parentId}>`, inline: true },
          { name: 'Content', value: message.content || '*No text content*', inline: false }
        )
        .setTimestamp()
        .setFooter({ text: `Message ID: ${message.id}` });
      
      if (imageAttachments.size === 1) {
        embed.setImage(imageAttachments.first().url);
      } else {
        embed.addFields({ 
          name: 'Attachments', 
          value: imageAttachments.map(a => a.url).join('\n'), 
          inline: false 
        });
      }
      
      await logChannel.send({ embeds: [embed] }).catch(() => {});
    }
  },
  ghostPings,
  ghostWatch,
  addGhostPing,
  getGhostPings,
  addGhostWatch,
  removeGhostWatch,
  getGhostWatches
};