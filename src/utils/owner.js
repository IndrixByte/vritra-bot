const { readJSON } = require('./storage.js');

const ABSOLUTES_PATH = './data/absolutes.json';

function getOwnerIds() {
  const ids = new Set();

  const envOwners = process.env.OWNER_IDS || process.env.OWNER_ID || '';
  envOwners
    .split(',')
    .map(id => id.trim())
    .filter(Boolean)
    .forEach(id => ids.add(id));

  const absolutes = readJSON(ABSOLUTES_PATH, {});
  const list = Array.isArray(absolutes) ? absolutes : (absolutes.owners || absolutes.absolutes || []);
  list.forEach(id => ids.add(String(id)));

  return ids;
}

function isOwner(userId) {
  if (!userId) return false;
  return getOwnerIds().has(String(userId));
}

module.exports = { getOwnerIds, isOwner };