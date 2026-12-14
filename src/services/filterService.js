const { readJSON, writeJSON } = require('../utils/storage.js');
const { PermissionFlagsBits } = require('discord.js');
const { isOwner } = require('../utils/owner.js');

const FILTERS_PATH = './data/filters.json';
const DEFAULT_ACTION = 'delete';
const DEFAULT_TIMEOUT_MS = 60000;
const HIT_WINDOW_MS = 5 * 60 * 1000;
const HIT_THRESHOLD = 3;

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a', '$': 's' };

let cache = null;
const hitTracker = new Map();

function loadFilters() {
  if (cache) return cache;
  const data = readJSON(FILTERS_PATH, {});
  cache = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  return cache;
}

function saveFilters(data) {
  cache = data;
  return writeJSON(FILTERS_PATH, data);
}

function updateGuildFilter(guildId, mutate) {
  const filters = loadFilters();
  let guild = filters[guildId];
  if (!guild) {
    guild = { words: [], userRules: {}, bypassRoles: [], action: DEFAULT_ACTION, timeoutMs: DEFAULT_TIMEOUT_MS };
    filters[guildId] = guild;
  }
  const result = mutate(guild);
  saveFilters(filters);
  return result;
}

function getGuildFilter(guildId) {
  const filters = loadFilters();
  const guild = filters[guildId];
  if (!guild) return { words: [], userRules: {}, bypassRoles: [], action: DEFAULT_ACTION, timeoutMs: DEFAULT_TIMEOUT_MS };
  return {
    words: Array.isArray(guild.words) ? guild.words : [],
    userRules: guild.userRules && typeof guild.userRules === 'object' ? guild.userRules : {},
    bypassRoles: Array.isArray(guild.bypassRoles) ? guild.bypassRoles : [],
    action: guild.action === 'timeout' ? 'timeout' : DEFAULT_ACTION,
    timeoutMs: Number.isFinite(guild.timeoutMs) ? guild.timeoutMs : DEFAULT_TIMEOUT_MS,
  };
}

/** Smart normalization: strip zero-width/invisible chars, NFKC, lowercase */
function normalizeText(text) {
  return String(text).replace(ZERO_WIDTH, '').normalize('NFKC').toLowerCase();
}

/** Anti-evasion collapse: strip dots/spaces/dashes, then apply leetspeak map */
function collapseText(text) {
  return normalizeText(text).replace(/[.\s-]/g, '').replace(/[01345@$]/g, ch => LEET[ch]);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matches(text, collapsed, entry) {
  const norm = normalizeText(entry);
  if (!norm) return false;
  const isPhrase = norm.includes(' ');

  if (norm.includes('*')) {
    let pattern = '';
    for (const ch of norm) {
      pattern += ch === '*' ? '.*' : escapeRegExp(ch);
    }
    return new RegExp(pattern).test(text) || new RegExp(pattern).test(collapsed);
  }

  const wordRegex = new RegExp(`\\b${escapeRegExp(norm)}\\b`);
  if (wordRegex.test(text) || wordRegex.test(collapsed)) return true;
  if (isPhrase && (text.includes(norm) || collapsed.includes(norm))) return true;
  return false;
}

function recordHit(guildId, userId) {
  const key = `${guildId}-${userId}`;
  const now = Date.now();
  const hits = (hitTracker.get(key) || []).filter(ts => now - ts < HIT_WINDOW_MS);
  hits.push(now);
  hitTracker.set(key, hits);
  return hits.length;
}

async function checkMessage(message) {
  if (!message.guild) return false;

  const author = message.author;
  const filter = getGuildFilter(message.guild.id);
  const words = filter.words || [];
  const userRules = filter.userRules || {};

  if (!words.length && Object.keys(userRules).length === 0) return false;

  const userRuleList = userRules[author.id];
  const userRuleActive = Array.isArray(userRuleList) && userRuleList.length > 0;
  const isBotOwner = isOwner(author.id);

  let exempt = false;
  if (!userRuleActive || isBotOwner) {
    exempt = author.bot || message.guild.ownerId === author.id;
    const member = message.member;
    if (member) {
      exempt = exempt
        || member.permissions.has(PermissionFlagsBits.Administrator)
        || member.permissions.has(PermissionFlagsBits.ManageMessages)
        || (filter.bypassRoles || []).some(roleId => member.roles.cache.has(roleId));
    }
  }
  if (exempt) return false;

  let member = message.member;
  if (!member) {
    member = await message.guild.members.fetch(author.id).catch(() => null);
  }

  const text = normalizeText(message.content || '');
  const collapsed = collapseText(text);

  const checkList = userRuleActive ? userRuleList : words;
  let matched = false;
  for (const entry of checkList) {
    if (matches(text, collapsed, entry)) {
      matched = true;
      break;
    }
  }
  if (!matched) return false;

  const hits = recordHit(message.guild.id, author.id);
  const shouldTimeout = filter.action === 'timeout' || hits >= HIT_THRESHOLD;

  try {
    await message.delete();
  } catch {}

  try {
    const { EmbedBuilder } = require('discord.js');
    const warning = await message.channel.send({
      embeds: [new EmbedBuilder()
        .setColor(0x2B2D31)
        .setDescription(`⚠︎ ${author}: That word/phrase is filtered here.`)],
      allowedMentions: { parse: [], repliedUser: false }
    });
    setTimeout(() => warning.delete().catch(() => {}), 3000).unref();
  } catch {}

  if (shouldTimeout && member && member.moderatable) {
    try {
      await member.timeout(filter.timeoutMs || DEFAULT_TIMEOUT_MS, 'Filtered word/phrase');
    } catch {}
  }

  return true;
}

function addFilterWord(guildId, word) {
  const norm = normalizeText(word);
  if (!norm) return false;
  return updateGuildFilter(guildId, guild => {
    if (guild.words.includes(norm)) return false;
    guild.words.push(norm);
    return true;
  });
}

function removeFilterWord(guildId, word) {
  const norm = normalizeText(word);
  if (!norm) return 0;
  return updateGuildFilter(guildId, guild => {
    const before = guild.words.length;
    guild.words = guild.words.filter(w => w !== norm);
    return before - guild.words.length;
  });
}

function toggleBypassRole(guildId, roleId) {
  return updateGuildFilter(guildId, guild => {
    const index = guild.bypassRoles.indexOf(roleId);
    if (index === -1) {
      guild.bypassRoles.push(roleId);
      return { action: 'added', bypassRoles: guild.bypassRoles };
    }
    guild.bypassRoles.splice(index, 1);
    return { action: 'removed', bypassRoles: guild.bypassRoles };
  });
}

function setFilterAction(guildId, action) {
  return updateGuildFilter(guildId, guild => {
    guild.action = action === 'timeout' ? 'timeout' : DEFAULT_ACTION;
    return guild.action;
  });
}

function setFilterTimeout(guildId, timeoutMs) {
  return updateGuildFilter(guildId, guild => {
    guild.timeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
    return guild.timeoutMs;
  });
}

function addUserRule(guildId, userId, phrase) {
  const norm = normalizeText(phrase);
  if (!norm) return false;
  return updateGuildFilter(guildId, guild => {
    guild.userRules = guild.userRules || {};
    const list = guild.userRules[userId] || (guild.userRules[userId] = []);
    if (list.includes(norm)) return false;
    list.push(norm);
    return true;
  });
}

function removeUserRule(guildId, userId, phrase) {
  const norm = normalizeText(phrase);
  if (!norm) return 0;
  return updateGuildFilter(guildId, guild => {
    guild.userRules = guild.userRules || {};
    const list = guild.userRules[userId] || [];
    const before = list.length;
    guild.userRules[userId] = list.filter(p => p !== norm);
    return before - guild.userRules[userId].length;
  });
}

function getUserRules(guildId, userId) {
  return (getGuildFilter(guildId).userRules || {})[userId] || [];
}

function setGuildFilter(guildId, data) {
  return updateGuildFilter(guildId, () => ({ words: [], userRules: {}, bypassRoles: [], action: DEFAULT_ACTION, timeoutMs: DEFAULT_TIMEOUT_MS, ...data }));
}

module.exports = {
  checkMessage,
  getGuildFilter,
  setGuildFilter,
  addFilterWord,
  removeFilterWord,
  toggleBypassRole,
  setFilterAction,
  setFilterTimeout,
  addUserRule,
  removeUserRule,
  getUserRules,
  normalizeText,
  collapseText,
  recordHit,
  HIT_THRESHOLD,
  HIT_WINDOW_MS,
};
