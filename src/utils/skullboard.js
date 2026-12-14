const { readJSON, writeJSON } = require('./storage.js');

const SKULLBOARD_FILE = './data/skullboard.json';
const SKULLS_FILE = './data/skulls.json';
const SKULL_EMOJI = '💀';
const THRESHOLD = 3;

function getSkullboardConfig(guildId) {
  const config = readJSON(SKULLBOARD_FILE, {});
  return config[guildId] || { channelId: null, threshold: THRESHOLD };
}

function setSkullboardConfig(guildId, config) {
  const allConfig = readJSON(SKULLBOARD_FILE, {});
  allConfig[guildId] = config;
  writeJSON(SKULLBOARD_FILE, allConfig);
}

function getUserSkulls(guildId, userId) {
  const data = readJSON(SKULLS_FILE, {});
  const guildData = data[guildId] || {};
  return guildData[userId] || { count: 0, messages: [] };
}

function addSkull(guildId, userId, messageId, channelId) {
  const data = readJSON(SKULLS_FILE, {});
  if (!data[guildId]) data[guildId] = {};
  if (!data[guildId][userId]) data[guildId][userId] = { count: 0, messages: [] };
  
  const userData = data[guildId][userId];
  if (!userData.messages.includes(messageId)) {
    userData.messages.push(messageId);
    userData.count = userData.messages.length;
    writeJSON(SKULLS_FILE, data);
  }
  return userData;
}

function removeSkull(guildId, userId, messageId) {
  const data = readJSON(SKULLS_FILE, {});
  if (!data[guildId] || !data[guildId][userId]) return null;
  
  const userData = data[guildId][userId];
  const index = userData.messages.indexOf(messageId);
  if (index !== -1) {
    userData.messages.splice(index, 1);
    userData.count = userData.messages.length;
    writeJSON(SKULLS_FILE, data);
  }
  return userData;
}

function getGuildSkullLeaderboard(guildId, limit = 10) {
  const data = readJSON(SKULLS_FILE, {});
  const guildData = data[guildId] || {};
  
  return Object.entries(guildData)
    .map(([userId, userData]) => ({ userId, ...userData }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

async function processSkullReaction(message, reaction, user, client, isAdd) {
  if (user.bot) return;
  if (reaction.emoji.name !== SKULL_EMOJI && reaction.emoji.id !== SKULL_EMOJI) return;
  
  const guildId = message.guild.id;
  const config = getSkullboardConfig(guildId);
  if (!config.channelId) return;
  
  const skullboardChannel = message.guild.channels.cache.get(config.channelId);
  if (!skullboardChannel) return;
  
  const count = reaction.count;
  
  if (isAdd && count >= config.threshold) {
    const existing = await skullboardChannel.messages.fetch({ limit: 100 }).then(msgs => 
      msgs.find(m => m.embeds[0]?.footer?.text?.includes(message.id))
    ).catch(() => null);
    
    if (existing) return;
    
    const author = message.author;
    const embed = {
      color: 0x2b2d31,
      author: { name: author.tag, icon_url: author.displayAvatarURL() },
      description: message.content || '*No content*',
      fields: [
        { name: 'Channel', value: `<#${message.channel.id}>`, inline: true },
        { name: 'Skulls', value: count.toString(), inline: true }
      ],
      footer: { text: `Message ID: ${message.id} • Author: ${author.id}` },
      timestamp: new Date().toISOString()
    };
    
    if (message.attachments.size > 0) {
      const attachment = message.attachments.first();
      if (attachment.contentType?.startsWith('image/')) {
        embed.image = { url: attachment.url };
      }
    }
    
    const sent = await skullboardChannel.send({ embeds: [embed] }).catch(() => null);
    if (sent) {
      addSkull(guildId, author.id, message.id, message.channel.id);
    }
  } else if (!isAdd && count < config.threshold) {
    const existing = await skullboardChannel.messages.fetch({ limit: 100 }).then(msgs => 
      msgs.find(m => m.embeds[0]?.footer?.text?.includes(message.id))
    ).catch(() => null);
    
    if (existing) {
      await existing.delete().catch(() => {});
      removeSkull(guildId, message.author.id, message.id);
    }
  }
}

module.exports = {
  SKULL_EMOJI,
  THRESHOLD,
  getSkullboardConfig,
  setSkullboardConfig,
  getUserSkulls,
  addSkull,
  removeSkull,
  getGuildSkullLeaderboard,
  processSkullReaction
};