const { readJSON, writeJSON } = require('./storage.js');

const TITLES_FILE = 'data/titles.json';
const MAX_TITLE_LENGTH = 32;

const NAMED_COLORS = {
  gold: '#FACC15',
  crimson: '#EF4444',
  red: '#EF4444',
  violet: '#9B87F5',
  purple: '#9B87F5',
  cyan: '#38BDF8',
  blue: '#38BDF8',
  pink: '#F472B6',
  rose: '#F472B6',
  emerald: '#10B981',
  green: '#10B981',
  white: '#FFFFFF',
};

const DEFAULT_COLOR = '#FACC15';
const OWNER_DEFAULT_TITLE = 'The Protagonist';
const OWNER_DEFAULT_COLOR = '#FACC15';

function loadTitles() {
  return readJSON(TITLES_FILE, {});
}

function saveTitles(titles) {
  return writeJSON(TITLES_FILE, titles);
}

function parseTitleColor(token) {
  if (!token) return DEFAULT_COLOR;
  const t = String(token).trim().toLowerCase();
  if (NAMED_COLORS[t]) return NAMED_COLORS[t];
  const hexMatch = token.match(/^#?([0-9a-fA-F]{6})$/);
  if (hexMatch) return `#${hexMatch[1].toUpperCase()}`;
  return DEFAULT_COLOR;
}

function normalizeFancyText(text) {
  if (!text) return '';
  return String(text)
    .normalize('NFKC')
    .replace(/[\uFE00-\uFE0F]/g, '')
    .replace(/[\u200B-\u200F\uFEFF]/g, '')
    .trim();
}

function normalizeEntry(entry) {
  if (typeof entry === 'string') {
    return { title: entry, color: DEFAULT_COLOR };
  }
  if (entry && typeof entry === 'object' && entry.title) {
    return { title: String(entry.title), color: entry.color || DEFAULT_COLOR };
  }
  return null;
}

function getTitle(guildId, userId) {
  const titles = loadTitles();
  const guildTitles = titles[guildId];
  if (!guildTitles) return null;
  const entry = guildTitles[userId];
  if (!entry) return null;
  return normalizeEntry(entry);
}

function setTitle(guildId, userId, title, color = DEFAULT_COLOR) {
  const titles = loadTitles();
  if (!titles[guildId]) titles[guildId] = {};
  titles[guildId][userId] = { title: String(title).slice(0, MAX_TITLE_LENGTH), color };
  return saveTitles(titles);
}

function clearTitle(guildId, userId) {
  const titles = loadTitles();
  if (!titles[guildId]) return false;
  if (!titles[guildId][userId]) return false;
  delete titles[guildId][userId];
  if (Object.keys(titles[guildId]).length === 0) {
    delete titles[guildId];
  }
  return saveTitles(titles);
}

function listTitles(guildId) {
  const titles = loadTitles();
  const guildTitles = titles[guildId];
  if (!guildTitles) return [];
  const result = [];
  for (const [userId, entry] of Object.entries(guildTitles)) {
    const normalized = normalizeEntry(entry);
    if (normalized) {
      result.push({ userId, title: normalized.title, color: normalized.color });
    }
  }
  return result;
}

module.exports = {
  getTitle,
  setTitle,
  clearTitle,
  listTitles,
  parseTitleColor,
  normalizeFancyText,
  MAX_TITLE_LENGTH,
  OWNER_DEFAULT_TITLE,
  OWNER_DEFAULT_COLOR,
  DEFAULT_COLOR,
};