const { readJSON, writeJSON } = require('../utils/storage.js');

const LEVELS_PATH = './data/levels.json';
const XP_PER_MESSAGE = 15;
const COOLDOWN_MS = 60 * 1000;

let cache = null;

function loadData() {
  if (cache) return cache;
  cache = readJSON(LEVELS_PATH, {});
  return cache;
}

function saveData(data) {
  cache = data;
  return writeJSON(LEVELS_PATH, data);
}

function getUserData(guildId, userId) {
  const data = loadData();
  return data[guildId] && data[guildId][userId] ? data[guildId][userId] : null;
}

function getXP(guildId, userId) {
  const user = getUserData(guildId, userId);
  return user ? user.xp : 0;
}

function getMessages(guildId, userId) {
  const user = getUserData(guildId, userId);
  return user ? user.messages : 0;
}

function getLevel(xp) {
  return Math.floor(Math.sqrt(xp / 100));
}

function addXP(userId, guildId) {
  const data = loadData();
  if (!data[guildId]) data[guildId] = {};

  const user = data[guildId][userId] || { xp: 0, messages: 0, lastXP: 0 };
  const now = Date.now();

  user.messages += 1;

  if (now - user.lastXP < COOLDOWN_MS) {
    data[guildId][userId] = user;
    saveData(data);
    return { xp: user.xp, messages: user.messages, level: getLevel(user.xp), leveledUp: false };
  }

  const beforeLevel = getLevel(user.xp);
  user.xp += XP_PER_MESSAGE;
  user.lastXP = now;

  data[guildId][userId] = user;
  saveData(data);

  return {
    xp: user.xp,
    messages: user.messages,
    level: getLevel(user.xp),
    leveledUp: getLevel(user.xp) > beforeLevel
  };
}

function getRank(guildId, userId) {
  const data = loadData();
  const guild = data[guildId];
  if (!guild) return 0;

  const entries = Object.entries(guild).sort((a, b) => b[1].xp - a[1].xp);
  const index = entries.findIndex(([id]) => id === userId);
  return index === -1 ? 0 : index + 1;
}

function getMessageRank(guildId, userId) {
  const data = loadData();
  const guild = data[guildId];
  if (!guild) return 0;

  const entries = Object.entries(guild).sort((a, b) => b[1].messages - a[1].messages);
  const index = entries.findIndex(([id]) => id === userId);
  return index === -1 ? 0 : index + 1;
}

function getLeaderboard(guildId, limit = 10) {
  const data = loadData();
  const guild = data[guildId];
  if (!guild) return [];

  return Object.entries(guild)
    .sort((a, b) => b[1].xp - a[1].xp)
    .slice(0, limit);
}

function getMessageLeaderboard(guildId) {
  const data = loadData();
  const guild = data[guildId];
  if (!guild) return [];

  return Object.entries(guild).sort((a, b) => b[1].messages - a[1].messages);
}

module.exports = {
  addXP,
  getXP,
  getMessages,
  getLevel,
  getRank,
  getLeaderboard,
  getMessageRank,
  getMessageLeaderboard,
  getUserData
};