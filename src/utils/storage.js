const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, '..', '..', 'data');
const jsonCache = new Map();

function resolveDataPath(filePath) {
  const normalized = String(filePath).replace(/\\/g, '/').replace(/^\.\//, '');
  const rel = normalized.startsWith('data/') ? normalized.slice(5) : normalized;
  const fullPath = path.resolve(DATA_DIR, rel);
  if (!fullPath.startsWith(DATA_DIR + path.sep) && fullPath !== DATA_DIR) {
    throw new Error(`Invalid data path: ${filePath}`);
  }
  return fullPath;
}

function readJSON(filePath, defaultValue = {}) {
  try {
    const fullPath = resolveDataPath(filePath);
    if (jsonCache.has(fullPath)) {
      return jsonCache.get(fullPath);
    }
    if (!fs.existsSync(fullPath)) {
      return defaultValue;
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    const parsed = JSON.parse(content);
    jsonCache.set(fullPath, parsed);
    return parsed;
  } catch (error) {
    console.error(`Error reading ${filePath}:`, error);
    return defaultValue;
  }
}

function writeJSON(filePath, data) {
  try {
    const fullPath = resolveDataPath(filePath);
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    jsonCache.set(fullPath, data);
    fs.writeFileSync(fullPath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error(`Error writing ${filePath}:`, error);
    return false;
  }
}

module.exports = { readJSON, writeJSON };
