const fs = require('fs');
const path = require('path');
const { readJSON, writeJSON } = require('./storage.js');
const { isOwner } = require('./owner.js');

const MANUAL_FILE = 'data/manual_ranks.json';
const RANK_CONFIG_FILE = 'data/rankConfig.json';
const RANK_CONFIG_PATH = path.resolve(__dirname, '..', '..', 'data', 'rankConfig.json');

const rankingsCache = new Map();
const RANKINGS_CACHE_TTL = 30 * 1000;

function readManual() { return readJSON(MANUAL_FILE, {}) || {}; }
function writeManual(data) { writeJSON(MANUAL_FILE, data); }

function setManualRank(guildId, userId, rankNum) {
  const data = readManual();
  if (!data[guildId]) data[guildId] = {};
  data[guildId][userId] = rankNum;
  writeManual(data);
}

function clearManualRank(guildId, userId) {
  const data = readManual();
  if (data[guildId] && data[guildId][userId] !== undefined) {
    delete data[guildId][userId];
    writeManual(data);
    return true;
  }
  return false;
}

function normalizeRankUserId(value) {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  const mention = s.match(/<@!?(\d{17,20})>/) || s.match(/^(\d{17,20})$/);
  if (mention) return mention[1];
  return s;
}

function normalizeRankConfig(raw) {
  const groups = [];
  if (raw && Array.isArray(raw.groups)) {
    for (const group of raw.groups) {
      if (!Array.isArray(group)) continue;
      const ids = [...new Set(group.map(normalizeRankUserId).filter(Boolean))];
      if (ids.length >= 2) groups.push(ids);
    }
  }
  const hidden = raw && Array.isArray(raw.hidden)
    ? [...new Set(raw.hidden.map(normalizeRankUserId).filter(Boolean))]
    : [];
  return { groups, hidden };
}

function getRankConfig() {
  try {
    if (!fs.existsSync(RANK_CONFIG_PATH)) {
      writeJSON(RANK_CONFIG_FILE, { groups: [], hidden: [] });
    }
  } catch {}
  const raw = readJSON(RANK_CONFIG_FILE, { groups: [], hidden: [] }) || {};
  const config = normalizeRankConfig(raw);
  return {
    groups: config.groups.map((group) => [...group]),
    hidden: [...config.hidden],
  };
}

function saveRankConfig(config) {
  const clean = normalizeRankConfig(config);
  writeJSON(RANK_CONFIG_FILE, clean);
  return {
    groups: clean.groups.map((group) => [...group]),
    hidden: [...clean.hidden],
  };
}

function linkRankAccounts(userIds) {
  const input = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map(normalizeRankUserId).filter(Boolean))];
  const config = getRankConfig();
  if (input.length < 2) {
    if (!input.length) return [];
    const existing = config.groups.find((group) => group.includes(input[0]));
    return existing ? [...existing] : [];
  }

  const merged = new Set(input);
  let remaining = config.groups.map((group) => [...group]);
  let changed = true;
  while (changed) {
    changed = false;
    remaining = remaining.filter((group) => {
      if (!group.some((id) => merged.has(id))) return true;
      const before = merged.size;
      group.forEach((id) => merged.add(id));
      if (merged.size !== before) changed = true;
      return false;
    });
  }

  const mergedGroup = [...merged];
  remaining.push(mergedGroup);
  saveRankConfig({ groups: remaining, hidden: config.hidden });
  return [...mergedGroup];
}

function unlinkRankAccount(userId) {
  const id = normalizeRankUserId(userId);
  if (!id) return false;
  const config = getRankConfig();
  let removed = false;
  const groups = [];
  for (const group of config.groups) {
    if (group.includes(id)) {
      removed = true;
      const rest = group.filter((memberId) => memberId !== id);
      if (rest.length >= 2) groups.push(rest);
    } else {
      groups.push([...group]);
    }
  }
  if (removed) saveRankConfig({ groups, hidden: config.hidden });
  return removed;
}

function toggleHiddenRank(userId) {
  const id = normalizeRankUserId(userId);
  if (!id) return false;
  const config = getRankConfig();
  const index = config.hidden.indexOf(id);
  let isHidden;
  if (index >= 0) {
    config.hidden.splice(index, 1);
    isHidden = false;
  } else {
    config.hidden.push(id);
    isHidden = true;
  }
  saveRankConfig(config);
  return isHidden;
}

const EXCLUDED_RANK_ROLE_NAMES = new Set(['alt', 'unranked']);

function memberRolePosition(member) {
  return Number(member?.roles?.highest?.position) || 0;
}

function hasExcludedRankRole(member) {
  try {
    const cache = member?.roles?.cache;
    if (!cache) return false;
    const roles = typeof cache.values === 'function' ? [...cache.values()] : Array.isArray(cache) ? cache : [];
    return roles.some((role) => EXCLUDED_RANK_ROLE_NAMES.has(String(role?.name || '').trim().toLowerCase()));
  } catch {
    return false;
  }
}

const STAFF_PERMS = [
  'Administrator',
  'ManageGuild',
  'BanMembers',
  'KickMembers',
  'ManageRoles',
  'ModerateMembers',
  'ManageMessages',
  'ManageChannels',
];

function isStaffMember(member) {
  if (member.guild.ownerId === member.id) return true;
  if (isOwner(member.id)) return true;
  return STAFF_PERMS.some(p => member.permissions.has(p));
}

function computeUnifiedRankings(guild) {
  const levelsData = readJSON('./data/levels.json', {}) || {};
  const activityData = levelsData[guild.id] || {};
  const manual = readManual();
  const guildManual = manual[guild.id] || {};
  const members = [...guild.members.cache.values()].filter(m => !m.user.bot);
  const entries = members.map(m => {
    const userId = m.id;
    const recordRaw = activityData[userId] || activityData.get?.(userId);
    const record = recordRaw && typeof recordRaw === 'object' ? recordRaw : null;
    const messages = record ? Math.max(0, Number(record.messages) || 0) : Math.max(0, Number(recordRaw) || 0);
    const xp = record ? Math.max(0, Number(record.xp) || 0) : messages;
    const manualRank = guildManual[userId];
    const isStaff = isStaffMember(m);
    return { member: m, userId, messages, xp, manualRank, isStaff };
  });

  const rankConfig = getRankConfig();
  const hiddenSet = new Set(rankConfig.hidden.map((id) => String(id)));

  let pool = entries.filter((e) => !hiddenSet.has(e.userId) && !hasExcludedRankRole(e.member));

  const activeCount = pool.filter((e) => (Number(e.xp) || 0) > 0).length;
  if (activeCount >= 10) {
    pool = pool.filter((e) => {
      if ((Number(e.xp) || 0) > 0) return true;
      if (e.userId === guild.ownerId) return true;
      if (e.manualRank !== undefined) return true;
      if (e.isStaff) return true;
      return false;
    });
  }

  const manualEntries = pool.filter(e => e.manualRank !== undefined).sort((a, b) => a.manualRank - b.manualRank);
  const staffEntries = pool.filter(e => e.manualRank === undefined && e.isStaff).sort((a, b) => memberRolePosition(b.member) - memberRolePosition(a.member) || b.messages - a.messages || b.xp - a.xp);
  const regularEntries = pool.filter(e => e.manualRank === undefined && !e.isStaff).sort((a, b) => b.messages - a.messages || b.xp - a.xp);

  const ordered = [...manualEntries, ...staffEntries, ...regularEntries];
  const provisionalIndex = new Map(ordered.map((e, i) => [e.userId, i]));

  const removeIds = new Set();
  for (const group of rankConfig.groups) {
    const groupSet = new Set(group.map((id) => String(id)));
    const candidates = ordered.filter((e) => groupSet.has(e.userId));
    if (candidates.length < 2) continue;
    const sorted = [...candidates].sort(
      (a, b) =>
        (Number(b.xp) || 0) - (Number(a.xp) || 0) ||
        memberRolePosition(b.member) - memberRolePosition(a.member) ||
        (provisionalIndex.get(a.userId) ?? 0) - (provisionalIndex.get(b.userId) ?? 0)
    );
    const winner = sorted[0];
    for (const candidate of candidates) {
      if (candidate.userId !== winner.userId) removeIds.add(candidate.userId);
    }
  }

  const filteredOrdered = ordered.filter((e) => !removeIds.has(e.userId));
  const total = filteredOrdered.length;
  return filteredOrdered.map((e, i) => {
    const xp = Math.max(0, Number(e.xp) || 0);
    return {
      rank: i + 1,
      total,
      tier: e.isStaff ? 'staff' : 'regular',
      messages: e.messages,
      xp,
      level: Math.floor(Math.sqrt(xp / 100)),
      userId: e.userId,
      member: e.member,
      isStaff: e.isStaff,
    };
  });
}

async function getUnifiedRankings(guild, client) {
  const cacheKey = guild.id;
  const now = Date.now();
  const cached = rankingsCache.get(cacheKey);
  if (cached && now - cached.timestamp < RANKINGS_CACHE_TTL) {
    return cached.data;
  }

  if (guild.members.cache.size < Math.floor((guild.memberCount || 0) * 0.9)) {
    await guild.members.fetch().catch(() => {});
  }

  const rankings = computeUnifiedRankings(guild);
  rankingsCache.set(cacheKey, { data: rankings, timestamp: Date.now() });
  return rankings;
}

module.exports = {
  setManualRank,
  clearManualRank,
  getUnifiedRankings,
  isStaffMember,
  linkRankAccounts,
  unlinkRankAccount,
  toggleHiddenRank,
  getRankConfig,
};
