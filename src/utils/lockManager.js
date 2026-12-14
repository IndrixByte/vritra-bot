const { readJSON, writeJSON } = require('./storage.js');
const { PermissionFlagsBits } = require('discord.js');

const LOCKS_PATH = './data/channel_locks.json';

function getLocks() {
  return readJSON(LOCKS_PATH, {});
}

function saveLocks(locks) {
  writeJSON(LOCKS_PATH, locks);
}

function getChannelSnapshot(guildId, channelId) {
  const locks = getLocks();
  return locks[guildId]?.[channelId] || null;
}

function setChannelSnapshot(guildId, channelId, snapshot) {
  const locks = getLocks();
  if (!locks[guildId]) locks[guildId] = {};
  if (!locks[guildId][channelId]) {
    locks[guildId][channelId] = snapshot;
    saveLocks(locks);
  }
}

function removeChannelSnapshot(guildId, channelId) {
  const locks = getLocks();
  if (locks[guildId] && locks[guildId][channelId]) {
    delete locks[guildId][channelId];
    if (Object.keys(locks[guildId]).length === 0) {
      delete locks[guildId];
    }
    saveLocks(locks);
    return true;
  }
  return false;
}

function getEveryoneOverwrite(channel) {
  return channel.permissionOverwrites.cache.get(channel.guild.roles.everyone.id);
}

function getPermissionState(overwrite, permission) {
  if (!overwrite) return null;
  const allow = overwrite.allow;
  const deny = overwrite.deny;
  if (allow.has(permission)) return true;
  if (deny.has(permission)) return false;
  return null;
}

async function lockChannel(channel, moderator, reason) {
  const guildId = channel.guild.id;
  const channelId = channel.id;

  const existingSnapshot = getChannelSnapshot(guildId, channelId);
  if (existingSnapshot) {
    throw new Error('Channel already locked');
  }

  const overwrite = getEveryoneOverwrite(channel);
  const prevSendMessages = getPermissionState(overwrite, PermissionFlagsBits.SendMessages);
  const prevSendInThreads = getPermissionState(overwrite, PermissionFlagsBits.SendMessagesInThreads);

  const snapshot = {
    SendMessages: prevSendMessages,
    SendMessagesInThreads: prevSendInThreads,
  };

  setChannelSnapshot(guildId, channelId, snapshot);

  await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
    SendMessages: false,
    SendMessagesInThreads: false,
  }, { reason: `Locked by ${moderator.tag}: ${reason}` });
}

async function unlockChannel(channel, moderator, reason) {
  const guildId = channel.guild.id;
  const channelId = channel.id;

  const snapshot = getChannelSnapshot(guildId, channelId);

  if (snapshot) {
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
      SendMessages: snapshot.SendMessages,
      SendMessagesInThreads: snapshot.SendMessagesInThreads,
    }, { reason: `Unlocked by ${moderator.tag}: ${reason}` });

    removeChannelSnapshot(guildId, channelId);
  } else {
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
      SendMessages: null,
      SendMessagesInThreads: null,
    }, { reason: `Unlocked by ${moderator.tag}: ${reason}` });
  }
}

module.exports = {
  lockChannel,
  unlockChannel,
  getChannelSnapshot,
  getLocks,
};