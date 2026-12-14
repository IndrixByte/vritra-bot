const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const sharp = require('sharp');
const { readJSON, writeJSON } = require('./storage.js');

const TEMP_DIR = path.resolve(__dirname, '../../temp_downloads');
const GUARD_DIR = './data/guards';
const GUARD_CONFIG_PATH = './data/guard_config.json';

function ensureTempDir() {
  if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
  }
}

async function downloadToTemp(url) {
  ensureTempDir();

  const response = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000 });
  const buffer = Buffer.from(response.data);

  let ext = '.png';
  try {
    ext = path.extname(new URL(url).pathname) || '.png';
  } catch {
    ext = '.png';
  }

  const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  const dest = path.join(TEMP_DIR, filename);
  fs.writeFileSync(dest, buffer);
  return dest;
}

async function dHashFromPipeline(pipeline) {
  const { data } = await pipeline
    .clone()
    .resize(9, 8, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = data[row * 9 + col];
      const right = data[row * 9 + col + 1];
      bits += left > right ? '1' : '0';
    }
  }

  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

async function dHash(imagePath) {
  return dHashFromPipeline(sharp(imagePath));
}

function buildRegions(width, height) {
  const halfW = Math.max(1, Math.floor(width / 2));
  const halfH = Math.max(1, Math.floor(height / 2));
  const quarterW = Math.max(1, Math.floor(width / 4));
  const quarterH = Math.max(1, Math.floor(height / 4));

  return [
    { name: 'top-left', left: 0, top: 0, width: halfW, height: halfH },
    { name: 'top-right', left: halfW, top: 0, width: Math.max(1, width - halfW), height: halfH },
    { name: 'bottom-left', left: 0, top: halfH, width: halfW, height: Math.max(1, height - halfH) },
    { name: 'bottom-right', left: halfW, top: halfH, width: Math.max(1, width - halfW), height: Math.max(1, height - halfH) },
    { name: 'center', left: quarterW, top: quarterH, width: Math.max(1, width - quarterW * 2), height: Math.max(1, height - quarterH * 2) }
  ];
}

async function dHashRegions(imagePath) {
  const metadata = await sharp(imagePath).metadata();
  const width = metadata.width || 1;
  const height = metadata.height || 1;

  const regions = [{ name: 'full', hash: await dHash(imagePath) }];

  for (const region of buildRegions(width, height)) {
    const pipeline = sharp(imagePath).extract({
      left: region.left,
      top: region.top,
      width: region.width,
      height: region.height
    });
    regions.push({ name: region.name, hash: await dHashFromPipeline(pipeline) });
  }

  return regions;
}

function hamming(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return Infinity;

  const a = BigInt('0x' + hexA);
  const b = BigInt('0x' + hexB);
  let diff = a ^ b;
  let count = 0;

  while (diff > 0n) {
    count += Number(diff & 1n);
    diff >>= 1n;
  }

  return count;
}

function isLowEntropyHash(hex) {
  if (typeof hex !== 'string') return true;
  let val = BigInt('0x' + hex);
  let ones = 0;
  while (val > 0n) {
    ones += Number(val & 1n);
    val >>= 1n;
  }
  return ones < 4 || ones > 60;
}

function guardFilePath(guildId) {
  return path.join(GUARD_DIR, `${guildId}.json`);
}

function getGuildGuardConfig(guildId) {
  const config = readJSON(GUARD_CONFIG_PATH, {});
  return config[guildId] || { threshold: 0.85, action: 'delete', logChannel: null };
}

function loadGuards(guildId) {
  const data = readJSON(guardFilePath(guildId), { guards: [] });
  if (!Array.isArray(data.guards)) data.guards = [];
  return data;
}

function saveGuards(guildId, data) {
  return writeJSON(guardFilePath(guildId), data);
}

function addGuard(guildId, guard) {
  const data = loadGuards(guildId);
  data.guards.push(guard);
  saveGuards(guildId, data);
  return data.guards;
}

function removeGuard(guildId, guardId) {
  const data = loadGuards(guildId);
  data.guards = data.guards.filter(g => g.id !== guardId);
  saveGuards(guildId, data);
  return data.guards;
}

function clearGuards(guildId) {
  saveGuards(guildId, { guards: [] });
  return [];
}

function bestMatch(regions, guards) {
  let best = Infinity;
  let matched = null;
  let matchedRegion = 'full';

  for (const guard of guards) {
    const guardRegions = guard.regions && guard.regions.length
      ? guard.regions
      : [{ name: 'full', hash: guard.hash }];

    for (const region of regions) {
      if (region.name !== 'full' && isLowEntropyHash(region.hash)) continue;

      for (const guardRegion of guardRegions) {
        if (region.name !== guardRegion.name) continue;
        if (guardRegion.name !== 'full' && isLowEntropyHash(guardRegion.hash)) continue;

        const distance = hamming(region.hash, guardRegion.hash);
        if (distance < best) {
          best = distance;
          matched = guard;
          matchedRegion = region.name;
        }
      }
    }
  }

  return { distance: best, guard: matched, region: matchedRegion };
}

async function checkImageAgainstGuards(imagePath, guildId) {
  const data = loadGuards(guildId);
  const guards = data.guards || [];
  if (guards.length === 0) return null;

  const guildConfig = getGuildGuardConfig(guildId);
  const threshold = typeof guildConfig.threshold === 'number' ? guildConfig.threshold : 0.85;
  const maxDistance = Math.max(0, Math.round((1 - threshold) * 64));

  const regions = await dHashRegions(imagePath);
  const { distance, guard, region } = bestMatch(regions, guards);

  if (guard && distance <= maxDistance) {
    return {
      distance,
      guard,
      region,
      matchType: distance <= 3 ? 'exact' : 'similar'
    };
  }

  return null;
}

module.exports = {
  downloadToTemp,
  dHash,
  dHashRegions,
  hamming,
  getGuildGuardConfig,
  loadGuards,
  saveGuards,
  addGuard,
  removeGuard,
  clearGuards,
  bestMatch,
  checkImageAgainstGuards
};