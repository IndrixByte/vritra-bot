const {
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  UserSelectMenuBuilder,
  ComponentType,
  MessageFlags,
} = require('discord.js');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const sharp = require('sharp');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { resolveUser, resolveMember } = require('../utils/resolve.js');
const { getTitle, normalizeFancyText } = require('../utils/titles.js');
const serverRank = require('../utils/serverRank.js');
let activityService = null;
try { activityService = require('../services/activityService.js'); } catch {}
const { hasPermission } = require('../utils/checkPerms.js');
const { isOwner } = require('../utils/owner.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');

const FONT_CANDIDATES = [
  ['/System/Library/Fonts/SFNS.ttf', 'SFPro'],
  ['/System/Library/Fonts/Supplemental/Arial Unicode.ttf', 'ArialUnicode'],
  ['/System/Library/Fonts/Helvetica.ttc', 'HelveticaFallback'],
  ['/System/Library/Fonts/PingFang.ttc', 'PingFang'],
  ['/System/Library/Fonts/AppleSDGothicNeo.ttc', 'AppleSDGothicNeo'],
];
const REGISTERED_FONTS = [];
for (const [fontPath, family] of FONT_CANDIDATES) {
  try {
    if (fs.existsSync(fontPath)) {
      GlobalFonts.registerFromPath(fontPath, family);
      REGISTERED_FONTS.push(family);
    }
  } catch { }
}
const FONT_STACK = REGISTERED_FONTS.length ? REGISTERED_FONTS.join(', ') : 'SFPro, sans-serif';

// --- 'rank Card Constants (760x240 logical @ 2x Retina = 1520x480) ---
const RANK_W = 760;
const RANK_H = 240;
const RANK_SCALE = 2;
const RANK_CW = RANK_W * RANK_SCALE;
const RANK_CH = RANK_H * RANK_SCALE;
const CORNER_R = 18;

const AVATAR_X = 35;
const AVATAR_Y = 45;
const AVATAR_SIZE = 136;
const AVATAR_R = 18;
const AVATAR_DECO_SCALE = 1.22;

const BAR_X = 200;
const BAR_Y = 164;
const BAR_W = 370;
const BAR_H = 38;
const BAR_CY = 183;

const RANK_X = 596;
const RANK_W_BOX = 148;
const RANK_CX = 670;

const OVAL_CX = 517;
const OVAL_CY = 56;

// --- 'ranks Leaderboard Constants (600x800 logical @ 2x Retina = 1200x1600) ---
const RANKS_W = 600;
const RANKS_H = 800;
const RANKS_SCALE = 2;
const RANKS_CW = RANKS_W * RANKS_SCALE;
const RANKS_CH = RANKS_H * RANKS_SCALE;

const PAGE1_BARS = [
  { y1: 117, y2: 193, cy: 155, cx: 76.5, r: 28 },
  { y1: 207, y2: 275, cy: 241, cx: 76, r: 28 },
  { y1: 289, y2: 355, cy: 322, cx: 76, r: 28 },
];
const PAGE1_ROWS = [
  { y1: 370, y2: 411, cy: 390.5, cx: 61.5, r: 16.5 },
  { y1: 422, y2: 461, cy: 441.5, cx: 61.5, r: 16.5 },
  { y1: 472, y2: 510, cy: 491, cx: 61.5, r: 16.5 },
  { y1: 522, y2: 560, cy: 541, cx: 61.5, r: 16.5 },
  { y1: 570, y2: 608, cy: 589, cx: 61.5, r: 16.5 },
  { y1: 619, y2: 657, cy: 638, cx: 61.5, r: 16.5 },
  { y1: 668, y2: 706, cy: 687, cx: 61.5, r: 16.5 },
];
const PAGE1_FOOTER = { y1: 722, y2: 765, cy: 743, cx: 61.5, r: 16.5 };

const PAGE2_ROWS = [
  { y1: 151, y2: 197, cy: 174, cx: 62, r: 16.5 },
  { y1: 209, y2: 253, cy: 231, cx: 62, r: 16.5 },
  { y1: 264, y2: 310, cy: 287, cx: 62, r: 16.5 },
  { y1: 321, y2: 363, cy: 342, cx: 62, r: 16.5 },
  { y1: 375, y2: 414, cy: 394.5, cx: 62, r: 16.5 },
  { y1: 425, y2: 465, cy: 445, cx: 62, r: 16.5 },
  { y1: 475, y2: 514, cy: 494.5, cx: 62, r: 16.5 },
  { y1: 525, y2: 564, cy: 544.5, cx: 62, r: 16.5 },
  { y1: 575, y2: 614, cy: 594.5, cx: 62, r: 16.5 },
  { y1: 628, y2: 664, cy: 646, cx: 62, r: 16.5 },
  { y1: 675, y2: 714, cy: 694.5, cx: 62, r: 16.5 },
];
const PAGE2_FOOTER = { y1: 725, y2: 765, cy: 745, cx: 62, r: 16.5 };

// --- Caches & Ignored Roles Persistence ---
const profileCache = new Map();
const PROFILE_TTL = 5 * 60 * 1000;
const inFlightProfiles = new Map();
const imageCache = new Map();
const inFlightImages = new Map();
const IMAGE_CACHE_MAX = 400;
const templateCache = new Map();
const rankingsCache = new Map();
const RANKINGS_TTL = 2 * 60 * 1000;
const pageRenderCache = new Map();
const PAGE_RENDER_TTL = 30 * 1000;
const HIDDEN_ROLES_PATH = path.resolve(__dirname, '..', '..', 'data', 'rank_hidden_roles.json');
const MANUAL_RANKS_PATH = path.resolve(__dirname, '..', '..', 'data', 'rank_manual_overrides.json');

function readManualOverridesMap() {
  try {
    if (!fs.existsSync(MANUAL_RANKS_PATH)) return {};
    const raw = fs.readFileSync(MANUAL_RANKS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function setLocalManualOverride(guildId, userId, num) {
  const map = readManualOverridesMap();
  if (!map[guildId] || typeof map[guildId] !== 'object') map[guildId] = {};
  map[guildId][userId] = num;
  try {
    fs.mkdirSync(path.dirname(MANUAL_RANKS_PATH), { recursive: true });
    fs.writeFileSync(MANUAL_RANKS_PATH, JSON.stringify(map, null, 2), 'utf8');
  } catch {}
}

function clearLocalManualOverride(guildId, userId) {
  const map = readManualOverridesMap();
  if (!map[guildId] || !(userId in map[guildId])) return false;
  delete map[guildId][userId];
  try {
    fs.mkdirSync(path.dirname(MANUAL_RANKS_PATH), { recursive: true });
    fs.writeFileSync(MANUAL_RANKS_PATH, JSON.stringify(map, null, 2), 'utf8');
  } catch {}
  return true;
}

function readHiddenRolesMap() {
  try {
    if (!fs.existsSync(HIDDEN_ROLES_PATH)) return {};
    const raw = fs.readFileSync(HIDDEN_ROLES_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getHiddenRoles(guildId) {
  const map = readHiddenRolesMap();
  const list = map[guildId];
  return Array.isArray(list) ? list : [];
}

function toggleHiddenRole(guildId, roleId) {
  const map = readHiddenRolesMap();
  const current = Array.isArray(map[guildId]) ? map[guildId] : [];
  const exists = current.includes(roleId);
  map[guildId] = exists ? current.filter((id) => id !== roleId) : [...current, roleId];
  try {
    fs.mkdirSync(path.dirname(HIDDEN_ROLES_PATH), { recursive: true });
    fs.writeFileSync(HIDDEN_ROLES_PATH, JSON.stringify(map, null, 2), 'utf8');
  } catch (err) {
    console.warn('[rankhide role] Failed to save ignored roles:', err.message);
  }
  return !exists;
}

async function resolveRoleFromArgs(guild, args) {
  const query = (args || []).join(' ').trim();
  if (!query) return null;
  const idMatch = query.match(/^<@&(\d+)>$|^(\d{17,20})$/);
  if (idMatch) {
    const roleId = idMatch[1] || idMatch[2];
    return guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));
  }
  const qLower = query.toLowerCase();
  const qNorm = (normalizeFancyText(query) || query).toLowerCase();
  const roles = [...guild.roles.cache.values()].filter((r) => r && r.id !== guild.id && r.name !== '@everyone');
  const normName = (r) => (normalizeFancyText(r.name) || r.name).toLowerCase();
  return (
    roles.find((r) => r.name.toLowerCase() === qLower || normName(r) === qNorm) ||
    roles.find((r) => r.name.toLowerCase().startsWith(qLower) || normName(r).startsWith(qNorm)) ||
    roles.find((r) => r.name.toLowerCase().includes(qLower) || normName(r).includes(qNorm)) ||
    null
  );
}

function setImageCache(key, img) {
  if (imageCache.size >= IMAGE_CACHE_MAX) {
    const firstKey = imageCache.keys().next().value;
    if (firstKey) imageCache.delete(firstKey);
  }
  imageCache.set(key, img);
}

// --- Color & Role Helpers ---
function colorToHex(value) {
  if (value == null || value === 0) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    return `#${value.toString(16).padStart(6, '0').toUpperCase()}`;
  }
  if (typeof value === 'string') {
    const m = value.match(/^#?([0-9a-fA-F]{6})$/);
    if (!m) return null;
    const hex = `#${m[1].toUpperCase()}`;
    return hex === '#000000' ? null : hex;
  }
  return null;
}

function hasRoleColor(role) {
  if (!role) return false;
  if (role.colors?.primaryColor && Number(role.colors.primaryColor) > 0) return true;
  if (role.color && Number(role.color) > 0) return true;
  if (role.hexColor && role.hexColor !== '#000000') return true;
  return false;
}

function roleHasAdministrator(role) {
  try {
    return Boolean(role?.permissions?.has?.('Administrator'));
  } catch {
    return false;
  }
}

function getDisplayRole(member, hiddenRoleIds = []) {
  const guildId = member?.guild?.id || null;
  const hiddenSet = new Set(hiddenRoleIds || []);
  let roles = [];
  try {
    const cache = member?.roles?.cache;
    if (cache) roles = typeof cache.values === 'function' ? [...cache.values()] : Array.isArray(cache) ? cache : [];
  } catch { }
  const sorted = roles
    .filter((r) => r && r.id !== guildId && r.name !== '@everyone' && !hiddenSet.has(r.id))
    .sort((a, b) => (Number(b.position) || 0) - (Number(a.position) || 0));

  if (!sorted.length) return null;

  const adminRole = sorted.find((r) => roleHasAdministrator(r));
  if (adminRole) {
    if (hasRoleColor(adminRole)) return adminRole;
    const coloredBeneath = sorted.find(
      (r) => (Number(r.position) || 0) <= (Number(adminRole.position) || 0) && hasRoleColor(r)
    );
    return coloredBeneath || adminRole;
  }

  return sorted.find((r) => hasRoleColor(r)) || sorted[0] || null;
}

function getRoleColors(role) {
  const primaryHex =
    colorToHex(role?.colors?.primaryColor) ||
    colorToHex(role?.hexColor) ||
    colorToHex(role?.color);
  const rawSecondary = colorToHex(role?.colors?.secondaryColor);
  const secondaryHex =
    rawSecondary && rawSecondary !== '#FFFFFF' && rawSecondary !== primaryHex
      ? rawSecondary
      : null;

  if (primaryHex) {
    return {
      primary: primaryHex,
      secondary: secondaryHex || primaryHex,
      isGradient: Boolean(secondaryHex),
    };
  }
  return {
    primary: '#9B87F5',
    secondary: '#9B87F5',
    isGradient: false,
  };
}

function isVcModRole(role) {
  const name = normalizeFancyText(role?.name || '') || role?.name || '';
  return /\b(vc|voice)\b/i.test(name) && !roleHasAdministrator(role);
}

function getRoleInfo(member, hiddenRoleIds = []) {
  const guildId = member?.guild?.id || null;
  const hiddenSet = new Set(hiddenRoleIds || []);
  const displayRole = getDisplayRole(member, hiddenRoleIds);
  const isOwner = member?.guild?.ownerId === member?.id;

  const activeRoles = [...(member?.roles?.cache?.values?.() || [])].filter(
    (r) => r && r.id !== guildId && r.name !== '@everyone' && !hiddenSet.has(r.id) && !isVcModRole(r)
  );
  const hasActivePerm = (flag) => activeRoles.some((r) => {
    try { return Boolean(r.permissions?.has?.(flag)); } catch { return false; }
  });

  const isAdmin = hasActivePerm('Administrator');
  const isMod = Boolean(
    hasActivePerm('ManageGuild') ||
    hasActivePerm('BanMembers') ||
    hasActivePerm('KickMembers') ||
    hasActivePerm('ManageRoles') ||
    hasActivePerm('ModerateMembers')
  );

  let authorityLabel = 'MEMBER';
  let authorityColor = '#CBD5E1';
  if (isOwner) {
    authorityLabel = 'OWNER';
    authorityColor = '#FACC15';
  } else if (isAdmin) {
    authorityLabel = 'ADMIN';
    authorityColor = '#FACC15';
  } else if (isMod) {
    authorityLabel = 'MOD';
    authorityColor = '#38BDF8';
  }

  const rawName = displayRole?.name === '@everyone' || !displayRole?.name ? 'Member' : displayRole.name;
  return {
    displayRole,
    isOwner,
    isAdmin,
    isMod,
    isElevated: isOwner || isAdmin || isMod,
    authorityLabel,
    authorityColor,
    roleName: normalizeFancyText(rawName) || 'Member',
    colors: getRoleColors(displayRole),
  };
}

function sanitizeDisplayName(rawName, fallbackUsername = 'Unknown') {
  const norm = normalizeFancyText(rawName || '') || '';
  let cleaned = norm
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/g, '')
    .replace(/[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g, '')
    .replace(/[\uE000-\uF8FF]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

  const hasUnicodeFont = REGISTERED_FONTS.includes('ArialUnicode');
  const hasRenderableText = hasUnicodeFont
    ? /[\p{L}\p{N}]/u.test(cleaned)
    : /^[\u0020-\u024F\u0370-\u03FF\u1E00-\u1EFF\u2000-\u206F]+$/.test(cleaned) && /[A-Za-z0-9\u00C0-\u024F\u0370-\u03FF]/.test(cleaned);

  if (!cleaned || !hasRenderableText) {
    const fb = (normalizeFancyText(fallbackUsername || '') || fallbackUsername || 'Unknown').trim();
    return fb || 'Unknown';
  }
  return cleaned;
}

function getMemberLevel(entry, member) {
  const direct = entry?.level ?? entry?.lvl;
  if (direct != null && Number.isFinite(Number(direct)) && Number(direct) > 0) {
    return Math.floor(Number(direct));
  }
  const cache = member?.roles?.cache;
  let bestRoleLvl = 0;
  if (cache) {
    for (const r of cache.values()) {
      const m = String(r?.name || '').match(/\b(?:level|lvl)\s*[:#-]?\s*(\d+)\b/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > bestRoleLvl) bestRoleLvl = n;
      }
    }
  }
  if (bestRoleLvl > 0) return bestRoleLvl;
  return direct != null && Number.isFinite(Number(direct)) ? Math.max(0, Math.floor(Number(direct))) : 0;
}

function getMemberLevelColors(member) {
  const cache = member?.roles?.cache;
  let bestRole = null;
  let bestLvl = -1;
  if (cache) {
    for (const r of cache.values()) {
      const m = String(r?.name || '').match(/\b(?:level|lvl)\s*[:#-]?\s*(\d+)\b/i);
      if (m && hasRoleColor(r)) {
        const n = parseInt(m[1], 10);
        if (n > bestLvl) {
          bestLvl = n;
          bestRole = r;
        }
      }
    }
  }
  if (bestRole) return getRoleColors(bestRole);
  return { primary: '#9B87F5', secondary: '#38BDF8', isGradient: true };
}

// --- Vector Drawing Helpers ---
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawRoundedImage(ctx, img, x, y, w, h, r) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
}

function drawSparkle(ctx, cx, cy, size, color = '#FACC15') {
  const s = size || 5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.quadraticCurveTo(s * 0.18, -s * 0.18, s, 0);
  ctx.quadraticCurveTo(s * 0.18, s * 0.18, 0, s);
  ctx.quadraticCurveTo(-s * 0.18, s * 0.18, -s, 0);
  ctx.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCrown(ctx, cx, cy, size, fillStyle = '#FACC15') {
  const w = size;
  const h = size * 0.78;
  const x = cx - w / 2;
  const y = cy - h / 2;
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w * 0.08, y + h * 0.2);
  ctx.lineTo(x + w * 0.32, y + h * 0.55);
  ctx.lineTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 0.68, y + h * 0.55);
  ctx.lineTo(x + w * 0.92, y + h * 0.2);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawUserIcon(ctx, cx, cy, size, color = '#CBD5E1') {
  const rHead = size * 0.24;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.22, rHead, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.42, size * 0.38, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCoverImage(ctx, img, x, y, w, h) {
  if (!img || !img.width || !img.height) return;
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function makeSmallAvatar(img, size = 32) {
  if (!img) return null;
  try {
    const small = createCanvas(size, size);
    const smallCtx = small.getContext('2d');
    smallCtx.drawImage(img, 0, 0, size, size);
    return small;
  } catch {
    return null;
  }
}

// --- Network & Template Loaders ---
async function fetchImageBuffer(url, timeout = 3500) {
  if (!url) return null;
  try {
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout });
    return Buffer.from(res.data);
  } catch {
    return null;
  }
}

async function fetchImage(url, maxSize = 256, timeout = 2000, keepAlpha = true) {
  if (!url) return null;
  const cacheKey = `${url}::${maxSize}::${keepAlpha ? 'a' : 'o'}`;
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);
  if (inFlightImages.has(cacheKey)) return inFlightImages.get(cacheKey);

  const job = (async () => {
    try {
      const buf = await fetchImageBuffer(url, timeout);
      if (!buf) return null;
      const pipe = sharp(buf).resize(maxSize, maxSize, { fit: 'inside', withoutEnlargement: true });
      const processed = keepAlpha
        ? await pipe.png().toBuffer()
        : await pipe.jpeg({ quality: 84 }).toBuffer();
      const img = await loadImage(processed);
      setImageCache(cacheKey, img);
      return img;
    } catch {
      return null;
    } finally {
      inFlightImages.delete(cacheKey);
    }
  })();

  inFlightImages.set(cacheKey, job);
  return job;
}

async function fetchUserProfileMeta(client, userId) {
  const cached = profileCache.get(userId);
  if (cached && Date.now() - cached.ts < PROFILE_TTL) return cached.data;
  if (inFlightProfiles.has(userId)) return inFlightProfiles.get(userId);

  const job = (async () => {
    try {
      const raw = await client.rest.get(`/users/${userId}`);
      let bannerUrl = null;
      if (raw?.banner) {
        bannerUrl = `https://cdn.discordapp.com/banners/${userId}/${raw.banner}.png?size=256`;
      }
      let nameplateUrl = null;
      const npAsset = raw?.collectibles?.nameplate?.asset;
      if (npAsset) {
        nameplateUrl = `https://cdn.discordapp.com/assets/collectibles/${npAsset}static.png`;
      }
      let decoUrl = null;
      if (raw?.avatar_decoration_data?.asset) {
        decoUrl = `https://cdn.discordapp.com/avatar-decoration-presets/${raw.avatar_decoration_data.asset}.png?size=128`;
      }
      const data = { bannerUrl, nameplateUrl, decoUrl };
      profileCache.set(userId, { ts: Date.now(), data });
      return data;
    } catch {
      return { bannerUrl: null, nameplateUrl: null, decoUrl: null };
    } finally {
      inFlightProfiles.delete(userId);
    }
  })();

  inFlightProfiles.set(userId, job);
  return job;
}

async function getRankTemplate() {
  const cacheKey = 'rank_cropped';
  if (templateCache.has(cacheKey)) return templateCache.get(cacheKey);

  const baseDir = path.resolve(__dirname, '..', '..', 'assets');
  const candidates = ['rank_template.png', 'rank_template.jpg'];
  for (const filename of candidates) {
    const filePath = path.join(baseDir, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const { data, info } = await sharp(filePath).raw().toBuffer({ resolveWithObject: true });
      const ch = info.channels;
      const bg = [data[0], data[1], data[2]];
      let minX = info.width;
      let minY = info.height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < info.height; y++) {
        for (let x = 0; x < info.width; x++) {
          const i = (y * info.width + x) * ch;
          const diff = Math.max(
            Math.abs(data[i] - bg[0]),
            Math.abs(data[i + 1] - bg[1]),
            Math.abs(data[i + 2] - bg[2])
          );
          if (diff > 32) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const pipeline =
        maxX >= 0
          ? sharp(filePath).extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
          : sharp(filePath);
      const buf = await pipeline.resize(RANK_CW, RANK_CH, { fit: 'fill' }).png().toBuffer();
      const img = await loadImage(buf);
      templateCache.set(cacheKey, img);
      return img;
    } catch (err) {
      console.warn(`Failed to load rank template ${filename}:`, err.message);
    }
  }
  return null;
}

async function getRanksTemplate(name) {
  const cacheKey = `${name}:${RANKS_CW}x${RANKS_CH}`;
  if (templateCache.has(cacheKey)) return templateCache.get(cacheKey);

  const baseDir = path.resolve(__dirname, '..', '..', 'assets');
  const candidates =
    name === 'ranksPage2'
      ? ['ranks_template_page2.jpg', 'ranks_template_page2.png']
      : ['ranks_template.jpg', 'ranks_template.png'];

  for (const filename of candidates) {
    const filePath = path.join(baseDir, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const buf = await sharp(filePath).resize(RANKS_CW, RANKS_CH, { fit: 'fill' }).png().toBuffer();
      const img = await loadImage(buf);
      templateCache.set(cacheKey, img);
      return img;
    } catch (err) {
      console.warn(`Failed to load ranks template ${filename}:`, err.message);
    }
  }
  return null;
}

async function getBlurredBannerImg(bannerUrl, avatarImg) {
  if (bannerUrl) {
    const cacheKey = `blurred_banner::${bannerUrl}`;
    if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);
    const b = await fetchImageBuffer(bannerUrl, 2500);
    if (b) {
      try {
        const buf = await sharp(b)
          .resize(96, 30, { fit: 'cover' })
          .blur(2)
          .modulate({ brightness: 0.65, saturation: 0.9 })
          .jpeg({ quality: 82 })
          .toBuffer();
        const img = await loadImage(buf);
        setImageCache(cacheKey, img);
        return img;
      } catch { }
    }
  }
  return avatarImg ? makeSmallAvatar(avatarImg, 48) : null;
}

// --- 'rank Card Renderer ---
async function renderRankCard({ member, guild, client, rank, total }) {
  const canvas = createCanvas(RANK_CW, RANK_CH);
  const ctx = canvas.getContext('2d');
  ctx.scale(RANK_SCALE, RANK_SCALE);

  const fetchedMember =
    guild.members.cache.get(member.id) ||
    (await guild.members.fetch(member.id).catch(() => member));
  const fetchedUser = fetchedMember.user || member.user;

  const cachedMeta = profileCache.get(member.id);
  const hasFreshMeta = cachedMeta && Date.now() - cachedMeta.ts < PROFILE_TTL;
  const metaPromise = hasFreshMeta
    ? Promise.resolve(cachedMeta.data)
    : Promise.race([
        fetchUserProfileMeta(client, member.id),
        new Promise((resolve) => setTimeout(() => resolve(null), 600)),
      ]);

  const avatarUrl = fetchedMember.displayAvatarURL({ extension: 'png', size: 256 });
  const [avatarImg, meta, templateImg] = await Promise.all([
    fetchImage(avatarUrl, 256, 1500, false),
    metaPromise,
    getRankTemplate(),
  ]);

  const decoUrl =
    meta?.decoUrl ||
    fetchedUser?.avatarDecorationURL?.({ extension: 'png', size: 256 }) ||
    null;
  const bannerUrl =
    meta?.bannerUrl ||
    fetchedMember?.bannerURL?.({ extension: 'png', size: 512 }) ||
    fetchedUser?.bannerURL?.({ extension: 'png', size: 512 }) ||
    null;

  const [decoImg, bannerImg] = await Promise.all([
    decoUrl ? fetchImage(decoUrl, 256, 2500) : Promise.resolve(null),
    getBlurredBannerImg(bannerUrl, avatarImg),
  ]);

  const titleObj = getTitle(guild.id, member.id);
  const hiddenRoleIds = getHiddenRoles(guild.id);
  const hiddenRoleSet = new Set(hiddenRoleIds);
  const roleInfo = getRoleInfo(fetchedMember, hiddenRoleIds);
  const { primary: pCol, secondary: sCol } = roleInfo.colors;

  const sortedGuildRoles = [...fetchedMember.roles.cache.values()]
    .filter((r) => r && r.id !== guild.id && r.name !== '@everyone' && !hiddenRoleSet.has(r.id))
    .sort((a, b) => b.position - a.position);
  const refRole = roleInfo.displayRole || sortedGuildRoles[0] || null;
  const rolePos = refRole
    ? guild.roles.cache.filter((r) => r.position > refRole.position).size + 1
    : 0;

  const pct = rank > 0 && total > 0 ? Math.max(1, Math.round((rank / total) * 100)) : 0;

  // Base dark card fill
  ctx.fillStyle = '#0C0D14';
  roundRect(ctx, 0, 0, RANK_W, RANK_H, CORNER_R);
  ctx.fill();

  // Frosted blurred banner/avatar background
  if (bannerImg) {
    ctx.save();
    roundRect(ctx, 0, 0, RANK_W, RANK_H, CORNER_R);
    ctx.clip();
    ctx.globalAlpha = 0.95;
    ctx.filter = 'brightness(0.45)';
    drawCoverImage(ctx, bannerImg, 0, 0, RANK_W, RANK_H);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Subtle vignette & sheen
  const vignette = ctx.createRadialGradient(
    RANK_W / 2,
    RANK_H / 2,
    0,
    RANK_W / 2,
    RANK_H / 2,
    Math.max(RANK_W, RANK_H) * 0.6
  );
  vignette.addColorStop(0, 'rgba(10, 11, 18, 0)');
  vignette.addColorStop(1, 'rgba(10, 11, 18, 0.25)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, RANK_W, RANK_H);

  const sheen = ctx.createLinearGradient(0, 0, RANK_W * 0.7, RANK_H * 0.7);
  sheen.addColorStop(0.0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, RANK_W, RANK_H);

  // Full cropped template + role-color silk wave tint
  if (templateImg) {
    let effectiveTemplate = templateImg;
    if (!roleInfo.isElevated) {
      const cleanT = createCanvas(RANK_CW, RANK_CH);
      const cleanCtx = cleanT.getContext('2d');
      cleanCtx.drawImage(templateImg, 0, 0, RANK_CW, RANK_CH);
      cleanCtx.globalCompositeOperation = 'destination-out';
      cleanCtx.fillStyle = '#000000';
      roundRect(cleanCtx, 466 * RANK_SCALE, 34 * RANK_SCALE, 112 * RANK_SCALE, 44 * RANK_SCALE, 22 * RANK_SCALE);
      cleanCtx.fill();
      cleanCtx.globalCompositeOperation = 'source-over';
      effectiveTemplate = cleanT;
    }

    ctx.save();
    roundRect(ctx, 0, 0, RANK_W, RANK_H, CORNER_R);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.95;
    ctx.drawImage(effectiveTemplate, 0, 0, RANK_W, RANK_H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    const tCanvas = createCanvas(RANK_CW, RANK_CH);
    const tCtx = tCanvas.getContext('2d');
    tCtx.drawImage(effectiveTemplate, 0, 0, RANK_CW, RANK_CH);
    tCtx.globalCompositeOperation = 'source-atop';
    const waveGrad = tCtx.createLinearGradient(0, 0, RANK_CW, 0);
    waveGrad.addColorStop(0.0, pCol);
    waveGrad.addColorStop(0.22, pCol);
    waveGrad.addColorStop(0.36, 'rgba(0,0,0,0)');
    waveGrad.addColorStop(0.64, 'rgba(0,0,0,0)');
    waveGrad.addColorStop(0.78, sCol);
    waveGrad.addColorStop(1.0, sCol);
    tCtx.fillStyle = waveGrad;
    tCtx.fillRect(0, 0, RANK_CW, RANK_CH);
    tCtx.globalCompositeOperation = 'source-over';

    ctx.save();
    roundRect(ctx, 0, 0, RANK_W, RANK_H, CORNER_R);
    ctx.clip();
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = 0.72;
    ctx.drawImage(tCanvas, 0, 0, RANK_W, RANK_H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  // Avatar & Decoration
  if (avatarImg) {
    const glowGrad = ctx.createRadialGradient(
      AVATAR_X + AVATAR_SIZE / 2,
      AVATAR_Y + AVATAR_SIZE / 2,
      AVATAR_SIZE * 0.4,
      AVATAR_X + AVATAR_SIZE / 2,
      AVATAR_Y + AVATAR_SIZE / 2,
      AVATAR_SIZE * 0.9
    );
    glowGrad.addColorStop(0, `${pCol}40`);
    glowGrad.addColorStop(1, `${pCol}00`);
    ctx.fillStyle = glowGrad;
    roundRect(ctx, AVATAR_X - 12, AVATAR_Y - 12, AVATAR_SIZE + 24, AVATAR_SIZE + 24, AVATAR_R + 12);
    ctx.fill();

    drawRoundedImage(ctx, avatarImg, AVATAR_X, AVATAR_Y, AVATAR_SIZE, AVATAR_SIZE, AVATAR_R);

    if (decoImg) {
      const decoSize = AVATAR_SIZE * AVATAR_DECO_SCALE;
      const decoX = AVATAR_X + (AVATAR_SIZE - decoSize) / 2;
      const decoY = AVATAR_Y + (AVATAR_SIZE - decoSize) / 2;
      ctx.drawImage(decoImg, decoX, decoY, decoSize, decoSize);
    }
  }

  // Display Name & @username & Title
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const MIDDLE_X = 190;
  const rightEdge = 546;
  const cleanDisplayName = sanitizeDisplayName(
    fetchedMember.displayName || fetchedUser.globalName || fetchedUser.username,
    fetchedUser.username
  );

  ctx.font = `bold 24px ${FONT_STACK}`;
  const maxNameWidth = 473 - 12 - MIDDLE_X;
  let nameText = cleanDisplayName;
  while (nameText.length > 0 && ctx.measureText(nameText + '...').width > maxNameWidth) {
    nameText = nameText.slice(0, -1);
  }
  if (nameText !== cleanDisplayName) nameText += '...';

  const nameGrad = ctx.createLinearGradient(MIDDLE_X, 0, MIDDLE_X + 300, 0);
  nameGrad.addColorStop(0, pCol);
  nameGrad.addColorStop(1, sCol);
  ctx.fillStyle = nameGrad;
  ctx.fillText(nameText, MIDDLE_X, 86);

  // Top-right oval badge (OWNER / ADMIN / MOD only — hidden for regular members)
  if (roleInfo.isElevated) {
    const pillLabel = roleInfo.authorityLabel;
    const cw = 11;
    const gap = 5;
    ctx.font = `bold 11px ${FONT_STACK}`;
    const lblW = ctx.measureText(pillLabel).width;
    const startX = OVAL_CX - (cw + gap + lblW) / 2;

    let badgeFill = roleInfo.authorityColor;
    if (roleInfo.isOwner || roleInfo.isAdmin) {
      const goldGrad = ctx.createLinearGradient(startX, OVAL_CY - 8, startX + cw + gap + lblW, OVAL_CY + 8);
      goldGrad.addColorStop(0, '#FEF08A');
      goldGrad.addColorStop(1, '#F59E0B');
      badgeFill = goldGrad;
      drawCrown(ctx, startX + cw / 2, OVAL_CY, cw, goldGrad);
    } else if (roleInfo.isMod) {
      drawSparkle(ctx, startX + cw / 2, OVAL_CY, cw * 0.45, '#38BDF8');
    } else {
      drawUserIcon(ctx, startX + cw / 2, OVAL_CY, cw * 1.15, '#CBD5E1');
    }

    ctx.fillStyle = badgeFill;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillLabel, startX + cw + gap, OVAL_CY + 0.5);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  // @username + optional title
  ctx.font = `13.5px ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  const usernameText = `@${fetchedUser.username}`;
  const usernameW = ctx.measureText(usernameText).width;
  ctx.fillText(usernameText, MIDDLE_X, 112);

  if (titleObj?.title) {
    const titleText = normalizeFancyText(titleObj.title);
    if (titleText) {
      ctx.font = 'italic 600 14px Georgia, serif';
      ctx.fillStyle = titleObj.color || '#FDE68A';
      const titlePrefix = '• ';
      const maxTitleWidth = rightEdge - (MIDDLE_X + usernameW + 8) - ctx.measureText(titlePrefix).width;
      let displayTitle = titleText;
      while (displayTitle.length > 0 && ctx.measureText(displayTitle + '...').width > maxTitleWidth) {
        displayTitle = displayTitle.slice(0, -1);
      }
      if (displayTitle !== titleText) displayTitle += '...';
      ctx.fillText(`${titlePrefix}${displayTitle}`, MIDDLE_X + usernameW + 8, 112);
    }
  }

  // Subtle horizontal divider above V crest
  const dividerGrad = ctx.createLinearGradient(190, 0, 546, 0);
  dividerGrad.addColorStop(0, 'rgba(255,255,255,0)');
  dividerGrad.addColorStop(0.1, 'rgba(255,255,255,0.14)');
  dividerGrad.addColorStop(0.4, `${pCol}40`);
  dividerGrad.addColorStop(0.6, `${sCol}40`);
  dividerGrad.addColorStop(0.9, 'rgba(255,255,255,0.14)');
  dividerGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = dividerGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(190, 136);
  ctx.lineTo(546, 136);
  ctx.stroke();

  // Unified Bottom Box ([✦ RoleName] | Role Position #X) for ALL users
  {
    const leftPillY = BAR_CY - 13;
    const leftPillH = 26;
    const leftPillR = 9;
    let roleName = roleInfo.roleName;
    ctx.font = `bold 11px ${FONT_STACK}`;
    while (roleName.length > 0 && ctx.measureText(`  ${roleName}... `).width + 28 > 180) {
      roleName = roleName.slice(0, -1);
    }
    if (roleName !== roleInfo.roleName) roleName += '...';
    const rolePillW = ctx.measureText(`  ${roleName} `).width + 28;

    const posText = `Role Position #${rolePos}`;
    ctx.font = `12.5px ${FONT_STACK}`;
    const posTextW = ctx.measureText(posText).width;
    const totalBarContentW = rolePillW + 24 + 14 + posTextW;
    const startX = 385 - totalBarContentW / 2;
    const leftPillX = startX;

    ctx.font = `bold 11px ${FONT_STACK}`;
    const leftPillGrad = ctx.createLinearGradient(leftPillX, leftPillY, leftPillX + rolePillW, leftPillY + leftPillH);
    leftPillGrad.addColorStop(0, `${pCol}33`);
    leftPillGrad.addColorStop(1, `${sCol}33`);
    ctx.fillStyle = leftPillGrad;
    roundRect(ctx, leftPillX, leftPillY, rolePillW, leftPillH, leftPillR);
    ctx.fill();

    const leftBorderGrad = ctx.createLinearGradient(leftPillX, leftPillY, leftPillX + rolePillW, leftPillY + leftPillH);
    leftBorderGrad.addColorStop(0, pCol);
    leftBorderGrad.addColorStop(1, sCol);
    ctx.strokeStyle = leftBorderGrad;
    ctx.lineWidth = 1.5;
    roundRect(ctx, leftPillX + 0.75, leftPillY + 0.75, rolePillW - 1.5, leftPillH - 1.5, leftPillR - 0.75);
    ctx.stroke();

    drawSparkle(ctx, leftPillX + 12, leftPillY + leftPillH / 2, 5, pCol);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(roleName, leftPillX + 22, leftPillY + leftPillH / 2);
    ctx.textBaseline = 'alphabetic';

    const dividerX = leftPillX + rolePillW + 12;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dividerX, 174);
    ctx.lineTo(dividerX, 192);
    ctx.stroke();

    const iconX = dividerX + 12;
    drawUserIcon(ctx, iconX, BAR_CY, 16, 'rgba(255,255,255,0.85)');
    ctx.font = `12.5px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(posText, iconX + 14, BAR_CY);
    ctx.textBaseline = 'alphabetic';
  }

  // Right RANK Box
  const RANK_BOX_Y = 42;
  ctx.font = `11px ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.textAlign = 'center';
  const labelY = 66;
  ctx.fillText('RANK', RANK_CX, labelY);

  const lineY = labelY - 4;
  const lineGrad = ctx.createLinearGradient(RANK_X + 18, 0, RANK_X + RANK_W_BOX - 18, 0);
  lineGrad.addColorStop(0, 'rgba(255,255,255,0)');
  lineGrad.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  lineGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(RANK_X + 18, lineY);
  ctx.lineTo(RANK_CX - 26, lineY);
  ctx.moveTo(RANK_CX + 26, lineY);
  ctx.lineTo(RANK_X + RANK_W_BOX - 18, lineY);
  ctx.stroke();

  const rankDisplay = rank > 0 ? `#${rank}` : '#—';
  let rankFontSize = 46;
  ctx.font = `bold ${rankFontSize}px ${FONT_STACK}`;
  while (rankFontSize > 24 && ctx.measureText(rankDisplay).width > RANK_W_BOX - 32) {
    rankFontSize -= 2;
    ctx.font = `bold ${rankFontSize}px ${FONT_STACK}`;
  }
  const rankNumGrad = ctx.createLinearGradient(RANK_X, RANK_BOX_Y + 48, RANK_X, RANK_BOX_Y + 96);
  rankNumGrad.addColorStop(0, '#FEF08A');
  rankNumGrad.addColorStop(1, '#F59E0B');
  ctx.fillStyle = rankNumGrad;
  ctx.fillText(rankDisplay, RANK_CX, 115);

  ctx.font = `12px ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(`of ${total.toLocaleString()}`, RANK_CX, 146);

  const topText = rank > 0 ? `TOP ${pct}%` : 'UNRANKED';
  ctx.font = `bold 11px ${FONT_STACK}`;
  const pillW = 98;
  const pillH = 25;
  const pillR = 12.5;
  const pillX = RANK_CX - pillW / 2;
  const pillY = 166 - pillH / 2;

  ctx.fillStyle = 'rgba(250,204,21,0.12)';
  roundRect(ctx, pillX, pillY, pillW, pillH, pillR);
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 1.5;
  roundRect(ctx, pillX + 0.75, pillY + 0.75, pillW - 1.5, pillH - 1.5, pillR - 0.75);
  ctx.stroke();

  const lblW = ctx.measureText(topText).width;
  const cw = 12;
  const gap = 5;
  const startX = RANK_CX - (cw + gap + lblW) / 2;
  drawCrown(ctx, startX + cw / 2, pillY + pillH / 2, cw, '#FACC15');
  ctx.fillStyle = '#FACC15';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(topText, startX + cw + gap, pillY + pillH / 2);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';

  return canvas.toBuffer('image/jpeg', 92);
}

// --- 'compare Card Renderer (840x472 logical @ 2x Retina = 1680x944) ---
const CMP_W = 840;
const CMP_H = 472;
const CMP_SCALE = 2;
const CMP_CW = CMP_W * CMP_SCALE;
const CMP_CH = CMP_H * CMP_SCALE;

async function getCompareTemplate() {
  const cacheKey = `compare:${CMP_CW}x${CMP_CH}`;
  if (templateCache.has(cacheKey)) return templateCache.get(cacheKey);
  const baseDir = path.resolve(__dirname, '..', '..', 'assets');
  for (const filename of ['compare_template.png', 'compare_template.jpg', 'compare_template.jpeg', 'compare_template.webp']) {
    const filePath = path.join(baseDir, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const buf = await sharp(filePath).resize(CMP_CW, CMP_CH, { fit: 'fill' }).png().toBuffer();
      const img = await loadImage(buf);
      templateCache.set(cacheKey, img);
      return img;
    } catch {}
  }
  return null;
}

async function getCompareBackdropImg(bannerUrl, avatarUrl) {
  const targetUrl = bannerUrl || avatarUrl;
  if (!targetUrl) return null;
  const isBanner = Boolean(bannerUrl);
  const cacheKey = `cmp_bg::${isBanner ? 'banner' : 'avatar'}::${targetUrl}`;
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);

  const buf = await fetchImageBuffer(targetUrl, 2500);
  if (!buf) return null;
  try {
    const out = await sharp(buf)
      .resize(480, 540, { fit: 'cover', kernel: 'lanczos3' })
      .blur(isBanner ? 2.2 : 5.5)
      .modulate({ brightness: 0.78, saturation: 1.15 })
      .png()
      .toBuffer();
    const img = await loadImage(out);
    setImageCache(cacheKey, img);
    return img;
  } catch {
    return null;
  }
}

async function getCompareNameBoxImg(bannerUrl, avatarUrl) {
  const targetUrl = bannerUrl || avatarUrl;
  if (!targetUrl) return null;
  const isBanner = Boolean(bannerUrl);
  const cacheKey = `cmp_namebox::${isBanner ? 'banner' : 'avatar'}::${targetUrl}`;
  if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);

  const buf = await fetchImageBuffer(targetUrl, 2500);
  if (!buf) return null;
  try {
    const out = await sharp(buf)
      .resize(360, 76, { fit: 'cover', kernel: 'lanczos3' })
      .blur(isBanner ? 0.9 : 3.2)
      .modulate({ brightness: 0.72, saturation: 1.12 })
      .png()
      .toBuffer();
    const img = await loadImage(out);
    setImageCache(cacheKey, img);
    return img;
  } catch {
    return null;
  }
}

async function fetchGuildMemberBannerUrl(client, guildId, userId) {
  try {
    const raw = await client.rest.get(`/guilds/${guildId}/members/${userId}`);
    if (raw?.banner) {
      const ext = raw.banner.startsWith('a_') ? 'gif' : 'png';
      return `https://cdn.discordapp.com/guilds/${guildId}/users/${userId}/banners/${raw.banner}.${ext}?size=1024`;
    }
  } catch {}
  return null;
}

async function fetchCompareMemberAssets(member, guild, client) {
  const fetchedMember =
    guild.members.cache.get(member.id) ||
    (await withSoftCap(guild.members.fetch(member.id).catch(() => null), 1200, null)) ||
    member;
  const fetchedUser = fetchedMember.user || member.user;

  const cachedMeta = profileCache.get(member.id);
  const hasFreshMeta = cachedMeta && Date.now() - cachedMeta.ts < PROFILE_TTL;
  const metaPromise = hasFreshMeta
    ? Promise.resolve(cachedMeta.data)
    : withSoftCap(fetchUserProfileMeta(client, member.id), 1500, null);

  const serverBannerPromise = fetchedMember?.bannerURL?.({ extension: 'png', size: 1024 })
    ? Promise.resolve(fetchedMember.bannerURL({ extension: 'png', size: 1024 }))
    : withSoftCap(fetchGuildMemberBannerUrl(client, guild.id, member.id), 1500, null);

  const avatarUrl =
    fetchedMember.displayAvatarURL?.({ extension: 'png', size: 256 }) ||
    fetchedUser?.displayAvatarURL?.({ extension: 'png', size: 256 });
  const fallbackAvatarUrl = fetchedUser?.displayAvatarURL?.({ extension: 'png', size: 256 });

  const [primaryAvatarImg, meta, serverBannerUrl] = await Promise.all([
    avatarUrl ? withSoftCap(fetchImage(avatarUrl, 256, 2500, false), 2500, null) : Promise.resolve(null),
    metaPromise,
    serverBannerPromise,
  ]);

  const avatarImg =
    primaryAvatarImg ||
    (fallbackAvatarUrl && fallbackAvatarUrl !== avatarUrl
      ? await withSoftCap(fetchImage(fallbackAvatarUrl, 256, 2000, false), 2000, null)
      : null);

  const decoUrl =
    meta?.decoUrl ||
    fetchedMember?.avatarDecorationURL?.({ extension: 'png', size: 128 }) ||
    fetchedUser?.avatarDecorationURL?.({ extension: 'png', size: 128 }) ||
    null;

  const bannerUrl =
    serverBannerUrl ||
    meta?.bannerUrl ||
    fetchedUser?.bannerURL?.({ extension: 'png', size: 1024 }) ||
    null;

  const nameplateUrl = meta?.nameplateUrl || null;
  const [decoImg, backdropImg, nameplateImg, nameBoxBannerImg] = await Promise.all([
    decoUrl ? withSoftCap(fetchImage(decoUrl, 128, 1800, true), 1800, null) : Promise.resolve(null),
    withSoftCap(getCompareBackdropImg(bannerUrl, avatarUrl), 2200, null),
    nameplateUrl ? withSoftCap(fetchImage(nameplateUrl, 512, 2000, true), 2000, null) : Promise.resolve(null),
    !nameplateUrl ? withSoftCap(getCompareNameBoxImg(bannerUrl, avatarUrl), 2000, null) : Promise.resolve(null),
  ]);

  return { fetchedMember, fetchedUser, avatarImg, decoImg, backdropImg, nameplateImg, nameBoxBannerImg };
}

async function renderCompareCard({ memberA, memberB, guild, client, rankings }) {
  const canvas = createCanvas(CMP_CW, CMP_CH);
  const ctx = canvas.getContext('2d');
  ctx.scale(CMP_SCALE, CMP_SCALE);

  const [templateImg, assetsA, assetsB] = await Promise.all([
    getCompareTemplate(),
    fetchCompareMemberAssets(memberA, guild, client),
    fetchCompareMemberAssets(memberB, guild, client),
  ]);

  const hiddenRoleIds = getHiddenRoles(guild.id);
  const hiddenRoleSet = new Set(hiddenRoleIds);
  const total = rankings.length;

  const buildStats = (assets, rawMember) => {
    const uid = rawMember.id;
    const entry = rankings.find((r) => r.userId === uid);
    const rank = entry?.rank || 0;
    const pct = rank > 0 && total > 0 ? Math.max(1, Math.round((rank / total) * 100)) : 0;
    const roleInfo = getRoleInfo(assets.fetchedMember, hiddenRoleIds);
    const sortedRoles = [...(assets.fetchedMember.roles?.cache?.values?.() || [])]
      .filter((r) => r && r.id !== guild.id && r.name !== '@everyone' && !hiddenRoleSet.has(r.id))
      .sort((a, b) => b.position - a.position);
    const refRole = roleInfo.displayRole || sortedRoles[0] || null;
    const rolePos = refRole ? guild.roles.cache.filter((r) => r.position > refRole.position).size + 1 : 0;
    const msgs = activityService?.getMessages?.(guild.id, uid) ?? Number(entry?.messages ?? entry?.xp ?? 0);
    const joinedAt = assets.fetchedMember.joinedAt || rawMember.joinedAt || new Date();
    const days = Math.max(1, Math.floor((Date.now() - joinedAt.getTime()) / (1000 * 60 * 60 * 24)));
    const pace = Number((msgs / days).toFixed(1));
    return { ...assets, uid, rank, pct, roleInfo, rolePos, msgs, days, pace };
  };

  const a = buildStats(assetsA, memberA);
  const b = buildStats(assetsB, memberB);

  ctx.save();
  roundRect(ctx, 0, 0, CMP_W, CMP_H, 20);
  ctx.clip();

  // 1. Dual split blurred server banner / full PFP backdrop
  ctx.fillStyle = '#070912';
  ctx.fillRect(0, 0, CMP_W, CMP_H);

  if (a.backdropImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CMP_W / 2, CMP_H);
    ctx.clip();
    ctx.globalAlpha = 0.78;
    drawCoverImage(ctx, a.backdropImg, 0, 0, CMP_W / 2 + 30, CMP_H);
    ctx.restore();
  }
  if (b.backdropImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(CMP_W / 2, 0, CMP_W / 2, CMP_H);
    ctx.clip();
    ctx.globalAlpha = 0.78;
    drawCoverImage(ctx, b.backdropImg, CMP_W / 2 - 30, 0, CMP_W / 2 + 30, CMP_H);
    ctx.restore();
  }

  // Smooth dark vignette & center seam blend so template + text stay legible
  const centerBlend = ctx.createLinearGradient(CMP_W / 2 - 80, 0, CMP_W / 2 + 80, 0);
  centerBlend.addColorStop(0, 'rgba(7, 9, 18, 0)');
  centerBlend.addColorStop(0.5, 'rgba(7, 9, 18, 0.72)');
  centerBlend.addColorStop(1, 'rgba(7, 9, 18, 0)');
  ctx.fillStyle = centerBlend;
  ctx.fillRect(0, 0, CMP_W, CMP_H);

  ctx.fillStyle = 'rgba(6, 8, 16, 0.34)';
  ctx.fillRect(0, 0, CMP_W, CMP_H);

  // 1b. Name box interiors: Discord nameplate if present, else crisp server banner / PFP
  const drawChamferCardClip = (x, y, w, h, c = 12) => {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  };

  const drawNameBoxBg = (f, side) => {
    const bx = side === 'left' ? 16 : 481;
    const by = 131;
    const bw = 342;
    const bh = 66;
    ctx.save();
    drawChamferCardClip(bx, by, bw, bh, 12);
    ctx.clip();

    if (f.nameplateImg) {
      ctx.fillStyle = 'rgba(10, 13, 24, 0.88)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.save();
      if (side === 'right') {
        // Mirror nameplate on right card so artwork sits in the open inner-left area
        ctx.translate(bx + bw, by);
        ctx.scale(-1, 1);
        drawCoverImage(ctx, f.nameplateImg, 0, 0, bw, bh);
      } else {
        drawCoverImage(ctx, f.nameplateImg, bx, by, bw, bh);
      }
      ctx.restore();
    } else if (f.nameBoxBannerImg) {
      ctx.globalAlpha = 0.85;
      drawCoverImage(ctx, f.nameBoxBannerImg, bx, by, bw, bh);
      ctx.globalAlpha = 1;
    }

    // Subtle legibility scrim behind the name/username side
    const scrim = side === 'left'
      ? ctx.createLinearGradient(bx, 0, bx + bw, 0)
      : ctx.createLinearGradient(bx + bw, 0, bx, 0);
    scrim.addColorStop(0, 'rgba(6, 8, 16, 0.62)');
    scrim.addColorStop(0.55, 'rgba(6, 8, 16, 0.36)');
    scrim.addColorStop(1, 'rgba(6, 8, 16, 0.08)');
    ctx.fillStyle = scrim;
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
  };

  drawNameBoxBg(a, 'left');
  drawNameBoxBg(b, 'right');

  // 2. Vritra Compare Template overlay (screen blend lets split banners & nameplates glow through)
  if (templateImg) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.94;
    ctx.drawImage(templateImg, 0, 0, CMP_W, CMP_H);
    ctx.restore();
  } else {
    const drawGlass = (bx, by, bw, bh, br = 12) => {
      ctx.fillStyle = 'rgba(10, 14, 26, 0.56)';
      roundRect(ctx, bx, by, bw, bh, br);
      ctx.fill();
      const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      g.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
      g.addColorStop(1, 'rgba(192, 38, 211, 0.45)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.2;
      roundRect(ctx, bx, by, bw, bh, br);
      ctx.stroke();
    };
    drawGlass(16, 129, 342, 68, 12);
    drawGlass(481, 129, 342, 68, 12);
    for (const ry of [244, 289, 334, 379]) drawGlass(41, ry, 757, 36, 9);
  }

  // 3. Header below top lotus
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 13px ${FONT_STACK}`;
  ctx.letterSpacing = '2.6px';
  ctx.fillStyle = '#F1F5F9';
  ctx.fillText('VRITRA  •  HEAD TO HEAD', CMP_W / 2, 74);
  ctx.letterSpacing = '0px';

  // 4. Wide Hero Cards (Left socket cx=50 cy=164, Right socket cx=788.5 cy=164)
  const drawFighter = (f, side, isWinner) => {
    const avSize = 46;
    const avCx = side === 'left' ? 50 : 788.5;
    const avCy = 164;
    const avX = avCx - avSize / 2;
    const avY = avCy - avSize / 2;

    if (f.avatarImg) {
      drawRoundedImage(ctx, f.avatarImg, avX, avY, avSize, avSize, 10);
      if (f.decoImg) {
        const ds = avSize * 1.24;
        ctx.drawImage(f.decoImg, avCx - ds / 2, avCy - ds / 2, ds, ds);
      }
    }
    if (isWinner) {
      ctx.save();
      ctx.shadowColor = 'rgba(250, 204, 21, 0.6)';
      ctx.shadowBlur = 8;
      drawCrown(ctx, avCx, 112, 22, '#FACC15');
      ctx.restore();
    }

    const dn = sanitizeDisplayName(
      f.fetchedMember.displayName || f.fetchedUser.globalName || f.fetchedUser.username,
      f.fetchedUser.username
    );
    ctx.font = `bold 21px ${FONT_STACK}`;
    let nameTxt = dn;
    const maxNameW = 244;
    while (nameTxt.length > 0 && ctx.measureText(nameTxt + '...').width > maxNameW) {
      nameTxt = nameTxt.slice(0, -1);
    }
    if (nameTxt !== dn) nameTxt += '...';

    const textX = side === 'left' ? 94 : 745;
    const nw = Math.max(80, ctx.measureText(nameTxt).width);
    const gx1 = side === 'left' ? textX : textX - nw;
    const ng = ctx.createLinearGradient(gx1, 0, gx1 + nw, 0);
    ng.addColorStop(0, f.roleInfo.colors.primary);
    ng.addColorStop(1, f.roleInfo.colors.secondary);
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 4;
    ctx.fillStyle = ng;
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(nameTxt, textX, 152);
    if (f.roleInfo.colors.secondary === '#000000' || f.roleInfo.colors.primary === '#000000') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 0.55;
      ctx.strokeText(nameTxt, textX, 152);
    }
    ctx.restore();

    ctx.font = `13.5px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
    ctx.textAlign = side === 'left' ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`@${f.fetchedUser.username}`, textX, 176);
  };

  const aWinsRank = a.rank > 0 && (b.rank === 0 || a.rank < b.rank);
  const bWinsRank = b.rank > 0 && (a.rank === 0 || b.rank < a.rank);
  drawFighter(a, 'left', aWinsRank);
  drawFighter(b, 'right', bWinsRank);

  // 5. VS label right below center Vajra (y=224, leaving Vajra at y=163 unobstructed)
  ctx.font = `bold 14px ${FONT_STACK}`;
  ctx.letterSpacing = '3.5px';
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('VS', CMP_W / 2, 224);
  ctx.letterSpacing = '0px';

  // 6. Four Stat Bars (x: 41..797, cy: 262, 307, 352, 395.5)
  const rows = [
    {
      cy: 262,
      label: 'RANK',
      valA: a.rank > 0 ? `#${a.rank}  •  Top ${a.pct}%` : 'Unranked',
      valB: b.rank > 0 ? `#${b.rank}  •  Top ${b.pct}%` : 'Unranked',
      winA: aWinsRank,
      winB: bWinsRank,
    },
    {
      cy: 307,
      label: 'MESSAGES',
      valA: a.msgs.toLocaleString(),
      valB: b.msgs.toLocaleString(),
      winA: a.msgs > b.msgs,
      winB: b.msgs > a.msgs,
    },
    {
      cy: 352,
      label: 'ACTIVITY',
      valA: `${a.pace}/d  •  ${a.days}d`,
      valB: `${b.pace}/d  •  ${b.days}d`,
      winA: a.pace > b.pace,
      winB: b.pace > a.pace,
    },
    {
      cy: 395.5,
      label: 'ROLE',
      valA: a.rolePos > 0 ? `#${a.rolePos}  •  ${a.roleInfo.roleName}` : a.roleInfo.roleName,
      valB: b.rolePos > 0 ? `#${b.rolePos}  •  ${b.roleInfo.roleName}` : b.roleInfo.roleName,
      winA: a.rolePos > 0 && (b.rolePos === 0 || a.rolePos < b.rolePos),
      winB: b.rolePos > 0 && (a.rolePos === 0 || b.rolePos < a.rolePos),
    },
  ];

  for (const r of rows) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${FONT_STACK}`;
    ctx.letterSpacing = '2.2px';
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(r.label, CMP_W / 2, r.cy + 0.5);
    ctx.letterSpacing = '0px';

    ctx.textAlign = 'left';
    ctx.font = `${r.winA ? 'bold' : '600'} 15.5px ${FONT_STACK}`;
    ctx.fillStyle = r.winA ? '#38BDF8' : '#F1F5F9';
    let txtA = String(r.valA);
    while (txtA.length > 0 && ctx.measureText(txtA + '...').width > 250) txtA = txtA.slice(0, -1);
    if (txtA !== String(r.valA)) txtA += '...';
    ctx.fillText(txtA, 62, r.cy + 0.5);

    ctx.textAlign = 'right';
    ctx.font = `${r.winB ? 'bold' : '600'} 15.5px ${FONT_STACK}`;
    ctx.fillStyle = r.winB ? '#E879F9' : '#F1F5F9';
    let txtB = String(r.valB);
    while (txtB.length > 0 && ctx.measureText(txtB + '...').width > 250) txtB = txtB.slice(0, -1);
    if (txtB !== String(r.valB)) txtB += '...';
    ctx.fillText(txtB, 778, r.cy + 0.5);
  }

  ctx.restore();
  return canvas.toBuffer('image/jpeg', 92);
}

// --- 'ranks Leaderboard Renderer ---
const MOD_PERM_FLAGS = [
  'Administrator',
  'ManageGuild',
  'BanMembers',
  'KickMembers',
  'ManageRoles',
  'ModerateMembers',
];

function getHighestModRolePosition(member, guild, hiddenRoleIds = []) {
  if (!member) return 0;
  if (guild?.ownerId === member.id) return Number.MAX_SAFE_INTEGER;
  const hiddenSet = new Set(hiddenRoleIds || []);
  let maxPos = 0;
  const cache = member.roles?.cache;
  if (!cache) return 0;
  for (const role of cache.values()) {
    if (!role || role.id === guild?.id || role.name === '@everyone' || hiddenSet.has(role.id) || isVcModRole(role)) continue;
    const hasModPerm = MOD_PERM_FLAGS.some((flag) => {
      try {
        return Boolean(role.permissions?.has?.(flag));
      } catch {
        return false;
      }
    });
    if (hasModPerm && role.position > maxPos) {
      maxPos = role.position;
    }
  }
  return maxPos;
}

function extractSnowflakeRankMap(obj, guildId, out = {}) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  if (obj[guildId] && typeof obj[guildId] === 'object' && !Array.isArray(obj[guildId])) {
    extractSnowflakeRankMap(obj[guildId], guildId, out);
  }
  for (const [k, v] of Object.entries(obj)) {
    if (/^\d{17,20}$/.test(k) && k !== guildId) {
      const n = Number(typeof v === 'object' && v !== null ? (v.rank ?? v.position ?? v.pos) : v);
      if (Number.isFinite(n) && n >= 1) out[k] = Math.floor(n);
    } else if (v && typeof v === 'object' && !Array.isArray(v) && k !== 'groups' && k !== 'hidden') {
      if (k === guildId || !/^\d{17,20}$/.test(k)) {
        extractSnowflakeRankMap(v, guildId, out);
      }
    }
  }
  return out;
}

function getManualRankMap(guildId) {
  const out = {};
  try {
    const cfg = typeof serverRank.getRankConfig === 'function' ? serverRank.getRankConfig() : null;
    if (cfg && typeof cfg === 'object') {
      extractSnowflakeRankMap(cfg, guildId, out);
    }
  } catch {}
  try {
    const localMap = readManualOverridesMap()[guildId];
    if (localMap && typeof localMap === 'object') {
      for (const [uid, val] of Object.entries(localMap)) {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 1) out[uid] = Math.floor(n);
      }
    }
  } catch {}
  return out;
}

async function getRankingsCached(guild) {
  const now = Date.now();
  const manualMap = getManualRankMap(guild.id);
  const manualSig = JSON.stringify(manualMap);
  const cached = rankingsCache.get(guild.id);
  if (cached && now - cached.ts < RANKINGS_TTL && cached.manualSig === manualSig) {
    return cached.data;
  }
  if (cached && cached.manualSig !== manualSig) {
    pageRenderCache.clear();
  }

  const raw = await serverRank.getUnifiedRankings(guild);
  const hiddenRoleIds = getHiddenRoles(guild.id);

  console.log('[RANKS DEBUG]', {
    manualMap,
    top3Raw: raw.slice(0, 3).map((e) => ({
      id: e.userId,
      rank: e.rank,
      manual: e.manual ?? e.isManual ?? e.manualRank ?? e.source ?? null,
    })),
  });

  const enriched = [...raw].map((entry, idx) => {
    const member = entry.member || guild.members.cache.get(entry.userId);
    const isFlagManual = Boolean(
      entry.isManual || entry.manual || entry.pinned || entry.isPinned || entry.source === 'manual'
    );
    const entryManual = Number(
      entry.manualRank ??
      entry.pinnedRank ??
      entry.overrideRank ??
      entry.customRank ??
      entry.setRank ??
      (isFlagManual ? (entry.rank || idx + 1) : 0)
    );
    const cfgManual = manualMap[entry.userId] || 0;
    const targetManual = cfgManual >= 1 ? cfgManual : (Number.isFinite(entryManual) && entryManual >= 1 ? Math.floor(entryManual) : 0);
    return {
      ...entry,
      member,
      _manualRank: targetManual,
      _modPos: getHighestModRolePosition(member, guild, hiddenRoleIds),
      _xp: Number(entry.xp ?? entry.totalXp ?? entry.score ?? entry.activity ?? 0),
      _origIdx: idx,
    };
  });

  // Also preserve explicit manual overrides if serverRank placed a lower-modPos user ahead of a higher-modPos user
  let maxModSeenAfter = 0;
  for (let i = enriched.length - 1; i >= 0; i--) {
    if (enriched[i]._manualRank < 1 && enriched[i]._modPos < maxModSeenAfter && i < 20) {
      enriched[i]._manualRank = i + 1;
    }
    if (enriched[i]._modPos > maxModSeenAfter) {
      maxModSeenAfter = enriched[i]._modPos;
    }
  }

  const pinned = enriched
    .filter((e) => e._manualRank >= 1)
    .sort((a, b) => a._manualRank - b._manualRank || a._origIdx - b._origIdx);

  const unpinned = enriched
    .filter((e) => e._manualRank < 1)
    .sort((a, b) => {
      if (a._modPos !== b._modPos) return b._modPos - a._modPos;
      if (a._xp !== b._xp) return b._xp - a._xp;
      return a._origIdx - b._origIdx;
    });

  const merged = [...unpinned];
  for (const p of pinned) {
    const insertAt = Math.max(0, Math.min(p._manualRank - 1, merged.length));
    merged.splice(insertAt, 0, p);
  }

  const data = merged.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  rankingsCache.set(guild.id, { ts: now, manualSig, data });
  return data;
}

function withSoftCap(promise, ms, fallback = null) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function fetchPageAssets(entries, guild, client, hiddenRoleIds = null) {
  const ignoredRoles = hiddenRoleIds || getHiddenRoles(guild.id);
  const resolved = await Promise.allSettled(
    entries.map(async (entry, idx) => {
      const uid = entry.userId || entry.member?.id;
      const isPriority = idx < 3;
      const member =
        entry.member ||
        guild.members.cache.get(uid) ||
        (await withSoftCap(guild.members.fetch(uid).catch(() => null), isPriority ? 700 : 400, null));
      if (!member) return { entry, member: null };

      const avatarUrl = member.displayAvatarURL({ extension: 'png', size: 128 });
      const cachedMeta = profileCache.get(uid);
      const hasFreshMeta = cachedMeta && Date.now() - cachedMeta.ts < PROFILE_TTL;

      const metaPromise = hasFreshMeta
        ? Promise.resolve(cachedMeta.data)
        : withSoftCap(fetchUserProfileMeta(client, uid), isPriority ? 750 : 400, null);

      const [avatarImg, meta] = await Promise.all([
        withSoftCap(fetchImage(avatarUrl, 128, 1500, false), isPriority ? 1000 : 700, null),
        metaPromise,
      ]);

      const decoUrl =
        meta?.decoUrl ||
        member.user?.avatarDecorationURL?.({ extension: 'png', size: 128 }) ||
        null;
      const bgUrl =
        meta?.bannerUrl ||
        member.bannerURL?.({ extension: 'png', size: 512 }) ||
        member.user?.bannerURL?.({ extension: 'png', size: 512 }) ||
        meta?.nameplateUrl ||
        null;

      const [decoImg, bgImg] = await Promise.all([
        decoUrl ? withSoftCap(fetchImage(decoUrl, 128, 1200, true), isPriority ? 750 : 400, null) : Promise.resolve(null),
        bgUrl ? withSoftCap(fetchImage(bgUrl, 512, 1500, false), isPriority ? 850 : 450, null) : Promise.resolve(null),
      ]);

      return {
        entry,
        member,
        avatarImg,
        decoImg,
        bgImg,
        roleInfo: getRoleInfo(member, ignoredRoles),
      };
    })
  );
  return resolved.map((r) => (r.status === 'fulfilled' ? r.value : { entry: null, member: null }));
}

function drawLeaderboardPill(ctx, x, cy, roleName, colors, fontSize = 10.5, pillH = 19) {
  ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
  let label = roleName || 'Member';
  while (label.length > 0 && ctx.measureText(label).width > 135) {
    label = label.slice(0, -1);
  }
  const tw = ctx.measureText(label).width;
  const pillW = tw + 24;
  const pillY = cy - pillH / 2;
  const pillR = pillH / 2;

  const fillGrad = ctx.createLinearGradient(x, pillY, x + pillW, pillY + pillH);
  fillGrad.addColorStop(0, `${colors.primary}30`);
  fillGrad.addColorStop(1, `${colors.secondary}30`);
  ctx.fillStyle = fillGrad;
  roundRect(ctx, x, pillY, pillW, pillH, pillR);
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(x, pillY, x + pillW, pillY + pillH);
  borderGrad.addColorStop(0, colors.primary);
  borderGrad.addColorStop(1, colors.secondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 1.2;
  roundRect(ctx, x + 0.6, pillY + 0.6, pillW - 1.2, pillH - 1.2, pillR - 0.6);
  ctx.stroke();

  drawSparkle(ctx, x + 10, cy, 4, colors.primary);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 18, cy + 0.5);
  return pillW;
}

function drawBarInteriorBg(ctx, barX, y1, barW, h, r, bgImg, avatarImg) {
  ctx.save();
  roundRect(ctx, barX, y1, barW, h, r);
  ctx.clip();

  if (bgImg) {
    ctx.globalAlpha = 0.74;
    drawCoverImage(ctx, bgImg, barX, y1, barW, h);
    ctx.globalAlpha = 1;
  } else if (avatarImg) {
    const small = makeSmallAvatar(avatarImg, 32);
    if (small) {
      ctx.globalAlpha = 0.36;
      ctx.imageSmoothingEnabled = true;
      drawCoverImage(ctx, small, barX, y1, barW, h);
      ctx.globalAlpha = 1;
    }
  }

  const scrim = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  scrim.addColorStop(0.0, 'rgba(10, 12, 18, 0.80)');
  scrim.addColorStop(0.45, 'rgba(10, 12, 18, 0.45)');
  scrim.addColorStop(1.0, 'rgba(10, 12, 18, 0.14)');
  ctx.fillStyle = scrim;
  ctx.fillRect(barX, y1, barW, h);
  ctx.restore();
}

function drawCircleAvatar(ctx, cx, cy, r, avatarImg, decoImg) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = '#2B2D31';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();

  if (decoImg) {
    const dr = r * 1.26;
    ctx.drawImage(decoImg, cx - dr, cy - dr, dr * 2, dr * 2);
  }
}

async function renderRanksCard({ guild, client, rankings, page = 1, invokerId }) {
  const t0 = Date.now();
  const totalUsers = rankings.length;
  const totalPages = totalUsers <= 10 ? 1 : 1 + Math.ceil((totalUsers - 10) / 11);
  const safePage = Math.max(1, Math.min(page, totalPages));

  const pageKey = `${guild.id}:${safePage}:${invokerId}`;
  const cachedPage = pageRenderCache.get(pageKey);
  if (cachedPage && Date.now() - cachedPage.ts < PAGE_RENDER_TTL) {
    return { buffer: cachedPage.buffer, totalPages, currentPage: safePage };
  }

  let startIdx;
  let endIdx;
  let slots;
  let footerSlot;
  if (safePage === 1) {
    startIdx = 0;
    endIdx = Math.min(10, totalUsers);
    slots = [...PAGE1_BARS, ...PAGE1_ROWS];
    footerSlot = PAGE1_FOOTER;
  } else {
    startIdx = 10 + (safePage - 2) * 11;
    endIdx = Math.min(startIdx + 11, totalUsers);
    slots = PAGE2_ROWS;
    footerSlot = PAGE2_FOOTER;
  }

  const pageEntries = rankings.slice(startIdx, endIdx);
  const tFetchStart = Date.now();
  const [template, assets, invokerAvatar] = await Promise.all([
    getRanksTemplate(safePage === 1 ? 'ranks' : 'ranksPage2'),
    fetchPageAssets(pageEntries, guild, client),
    (async () => {
      const invokerMember =
        guild.members.cache.get(invokerId) ||
        (await withSoftCap(guild.members.fetch(invokerId).catch(() => null), 400, null));
      if (!invokerMember) return null;
      return withSoftCap(
        fetchImage(invokerMember.displayAvatarURL({ extension: 'png', size: 128 }), 128, 1000, false),
        500,
        null
      );
    })(),
  ]);
  const tFetch = Date.now() - tFetchStart;

  const tDrawStart = Date.now();
  const canvas = createCanvas(RANKS_CW, RANKS_CH);
  const ctx = canvas.getContext('2d');
  ctx.scale(RANKS_SCALE, RANKS_SCALE);

  if (template) {
    ctx.drawImage(template, 0, 0, RANKS_W, RANKS_H);
  } else {
    ctx.fillStyle = '#0B0D14';
    ctx.fillRect(0, 0, RANKS_W, RANKS_H);
  }

  // Header
  const cleanGuildName = (normalizeFancyText(guild.name) || 'SERVER').toUpperCase();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `bold 18px ${FONT_STACK}`;
  ctx.fillText(`${cleanGuildName} LEADERBOARD`, 300, 42);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `11px ${FONT_STACK}`;
  ctx.fillText(`TOP MEMBERS • PAGE ${safePage} / ${totalPages}`, 300, 62);

  // Draw Rows
  for (let i = 0; i < pageEntries.length; i++) {
    const slot = slots[i];
    const item = assets[i];
    if (!slot || !item?.member) continue;

    const { member, avatarImg, decoImg, bgImg, roleInfo } = item;
    const rankNum = pageEntries[i].rank || startIdx + i + 1;
    const isTop3 = safePage === 1 && i < 3;

    if (isTop3) {
      // Paint dark cosmic glass card over baked-in Gold/Silver/Bronze template frame
      const bx = 26;
      const by = slot.y1 + 1;
      const bw = 548;
      const bh = slot.y2 - slot.y1 - 2;
      const br = 14;
      ctx.fillStyle = '#080B16';
      roundRect(ctx, bx, by, bw, bh, br);
      ctx.fill();

      drawBarInteriorBg(ctx, bx + 2, by + 2, bw - 4, bh - 4, br - 2, bgImg, avatarImg);

      // Celestial nebula tint + subtle starlight sparkles
      ctx.save();
      roundRect(ctx, bx + 2, by + 2, bw - 4, bh - 4, br - 2);
      ctx.clip();
      const nebGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      nebGrad.addColorStop(0, i < 2 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(99, 102, 241, 0.12)');
      nebGrad.addColorStop(0.5, 'rgba(139, 92, 246, 0.08)');
      nebGrad.addColorStop(1, i < 2 ? 'rgba(232, 121, 249, 0.16)' : 'rgba(34, 211, 238, 0.14)');
      ctx.fillStyle = nebGrad;
      ctx.fillRect(bx, by, bw, bh);
      drawSparkle(ctx, bx + bw - 26, by + 18, 4.5, '#E0F2FE');
      drawSparkle(ctx, bx + bw - 48, by + bh - 18, 3, '#C084FC');
      drawSparkle(ctx, bx + bw - 18, by + bh - 24, 2.5, '#38BDF8');
      ctx.restore();

      // Celestial hierarchy border (Astral Cyan -> Violet -> Magenta for #1/#2, Indigo -> Cyan for #3)
      const frameGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      if (i < 2) {
        frameGrad.addColorStop(0, '#38BDF8');
        frameGrad.addColorStop(0.5, '#A855F7');
        frameGrad.addColorStop(1, '#F472B6');
      } else {
        frameGrad.addColorStop(0, '#818CF8');
        frameGrad.addColorStop(1, '#22D3EE');
      }
      ctx.save();
      ctx.shadowColor = i < 2 ? 'rgba(168, 85, 247, 0.55)' : 'rgba(56, 189, 248, 0.45)';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = frameGrad;
      ctx.lineWidth = 1.7;
      roundRect(ctx, bx + 0.85, by + 0.85, bw - 1.7, bh - 1.7, br);
      ctx.stroke();

      // Subtle inner celestial hairline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 0.7;
      roundRect(ctx, bx + 3, by + 3, bw - 6, bh - 6, br - 2);
      ctx.stroke();
      ctx.restore();
    } else {
      drawBarInteriorBg(ctx, 33, slot.y1 + 4, 534, slot.y2 - slot.y1 - 8, 8, bgImg, avatarImg);
    }
    drawCircleAvatar(ctx, slot.cx, slot.cy, slot.r, avatarImg, decoImg);

    const cleanName = sanitizeDisplayName(
      member.displayName || member.user?.globalName || member.user?.username,
      member.user?.username || 'Unknown'
    );
    const isStaffRanked = (pageEntries[i]._modPos || 0) > 0;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 4;

    if (isTop3) {
      const textX = 120;
      const rankLabel = `#${rankNum}`;

      ctx.font = `bold 15px ${FONT_STACK}`;
      ctx.fillStyle = roleInfo.colors.primary || '#E2E8F0';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(rankLabel, textX, isStaffRanked ? slot.cy - 11 : slot.cy);
      const rkW = ctx.measureText(rankLabel).width;

      ctx.font = `bold 16px ${FONT_STACK}`;
      ctx.fillStyle = '#FFFFFF';
      let nameTxt = cleanName;
      while (nameTxt.length > 0 && ctx.measureText(nameTxt).width > 340) nameTxt = nameTxt.slice(0, -1);
      ctx.fillText(nameTxt, textX + rkW + 8, isStaffRanked ? slot.cy - 11 : slot.cy);

      if (isStaffRanked) {
        ctx.shadowBlur = 0;
        drawLeaderboardPill(ctx, textX, slot.cy + 12, roleInfo.roleName, roleInfo.colors, 10.5, 20);
      }
    } else {
      const textX = 92;
      const rankLabel = `#${rankNum}`;

      ctx.font = `bold 13px ${FONT_STACK}`;
      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(rankLabel, textX, slot.cy);
      const rkW = ctx.measureText(rankLabel).width;

      ctx.font = `600 13.5px ${FONT_STACK}`;
      ctx.fillStyle = '#F1F5F9';
      let nameTxt = cleanName;
      while (nameTxt.length > 0 && ctx.measureText(nameTxt).width > 260) nameTxt = nameTxt.slice(0, -1);
      const nameX = textX + rkW + 8;
      ctx.fillText(nameTxt, nameX, slot.cy);
      const nameW = ctx.measureText(nameTxt).width;

      if (isStaffRanked) {
        ctx.shadowBlur = 0;
        drawLeaderboardPill(ctx, nameX + nameW + 10, slot.cy, roleInfo.roleName, roleInfo.colors, 10, 18);
      }
    }
    ctx.restore();
  }

  // Footer Bar
  const invokerEntry = rankings.find((r) => r.userId === invokerId);
  const invokerRank = invokerEntry?.rank || 0;
  drawCircleAvatar(ctx, footerSlot.cx, footerSlot.cy, footerSlot.r, invokerAvatar, null);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 12.5px ${FONT_STACK}`;
  ctx.fillText(
    `Your Rank: ${invokerRank > 0 ? `#${invokerRank}` : '#—'} of ${totalUsers.toLocaleString()}`,
    92,
    footerSlot.cy
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = `11.5px ${FONT_STACK}`;
  ctx.fillText(`Page ${safePage} / ${totalPages}`, 556, footerSlot.cy);

  const tDraw = Date.now() - tDrawStart;
  const tEncStart = Date.now();
  const buffer = canvas.toBuffer('image/jpeg', 92);
  const tEnc = Date.now() - tEncStart;
  console.log(
    `[RANKS TIMING] fetch=${tFetch}ms draw=${tDraw}ms encode=${tEnc}ms total=${Date.now() - t0}ms`
  );
  pageRenderCache.set(pageKey, { ts: Date.now(), buffer });

  return { buffer, totalPages, currentPage: safePage };
}

function prefetchLeaderboardPage(rankings, currentPage, guild, client) {
  const totalUsers = rankings.length;
  const totalPages = totalUsers <= 10 ? 1 : 1 + Math.ceil((totalUsers - 10) / 11);
  const nextPage = currentPage + 1;
  if (nextPage > totalPages) return;
  const startIdx = 10 + (nextPage - 2) * 11;
  const entries = rankings.slice(startIdx, startIdx + 11);
  if (!entries.length) return;
  const hiddenRoleIds = getHiddenRoles(guild.id);
  setImmediate(() => {
    fetchPageAssets(entries, guild, client, hiddenRoleIds).catch(() => {});
  });
}

function buildLeaderboardButtons(currentPage, totalPages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('lb_prev')
      .setLabel('\u25C0 Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(currentPage <= 1),
    new ButtonBuilder()
      .setCustomId('lb_myrank')
      .setLabel('My Rank')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('lb_next')
      .setLabel('\u25B6 Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(currentPage >= totalPages)
  );
}

// --- Command Handlers ---
async function parseUserIdsFromArgs(guild, args) {
  const ids = new Set();
  for (const arg of args) {
    const m = String(arg).match(/^<@!?(\d+)>$|^(\d{17,20})$/);
    if (m) {
      ids.add(m[1] || m[2]);
    } else if (arg.trim()) {
      const mem = await resolveMember(guild, arg.trim()).catch(() => null);
      if (mem) ids.add(mem.id);
    }
  }
  return [...ids];
}

async function handleLeaderboard(message, client) {
  const guild = message.guild;
  if (!guild) return;

  const rankings = await getRankingsCached(guild);
  const { buffer, totalPages, currentPage } = await renderRanksCard({
    guild,
    client,
    rankings,
    page: 1,
    invokerId: message.author.id,
  });

  const attachment = new AttachmentBuilder(buffer, { name: 'ranks.jpg' });
  const row = buildLeaderboardButtons(currentPage, totalPages);
  const reply = await message
    .reply({
      files: [attachment],
      components: [row],
      allowedMentions: { parse: [], repliedUser: false },
    })
    .catch(() => null);
  if (!reply) return;

  prefetchLeaderboardPage(rankings, currentPage, guild, client);

  const collector = reply.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 180000,
  });

  let page = currentPage;
  collector.on('collect', async (i) => {
    try {
      if (i.customId === 'lb_myrank') {
        const acked = await i.deferReply({ flags: MessageFlags.Ephemeral }).then(() => true).catch((err) => {
          if (err?.code === 10062 || err?.code === 40060) return false;
          throw err;
        });
        if (!acked) return;
        const clickerId = i.user.id;
        const member =
          guild.members.cache.get(clickerId) ||
          (await guild.members.fetch(clickerId).catch(() => null)) ||
          i.member;
        if (!member) {
          await i.editReply({ content: 'Could not find your member record.' }).catch(() => { });
          return;
        }
        const entry = rankings.find((r) => r.userId === clickerId);
        const buf = await renderRankCard({
          member,
          guild,
          client,
          rank: entry?.rank || 0,
          total: rankings.length,
        });
        await i.editReply({ files: [new AttachmentBuilder(buf, { name: 'rank.jpg' })] });
        return;
      }

      if (i.customId === 'lb_prev' || i.customId === 'lb_next') {
        const acked = await i.deferUpdate().then(() => true).catch((err) => {
          if (err?.code === 10062 || err?.code === 40060) return false;
          throw err;
        });
        if (!acked) return;
        if (i.user.id !== message.author.id) {
          await i
            .followUp({ content: 'Only the command author can flip pages.', flags: MessageFlags.Ephemeral })
            .catch(() => { });
          return;
        }
        page = i.customId === 'lb_prev' ? Math.max(1, page - 1) : Math.min(totalPages, page + 1);
        const pageData = await renderRanksCard({
          guild,
          client,
          rankings,
          page,
          invokerId: message.author.id,
        });
        await i.editReply({
          attachments: [],
          files: [new AttachmentBuilder(pageData.buffer, { name: 'ranks.jpg' })],
          components: [buildLeaderboardButtons(pageData.currentPage, pageData.totalPages)],
        });
        prefetchLeaderboardPage(rankings, pageData.currentPage, guild, client);
      }
    } catch (err) {
      if (err?.code !== 10062 && err?.code !== 40060) {
        console.error('[ranks button error]', err);
      }
    }
  });

  collector.on('end', () => {
    reply.edit({ components: [] }).catch(() => { });
  });
}

async function handleRank(message, args, client) {
  const guild = message.guild;
  if (!guild) return;

  const targetInput = (args || []).join(' ').trim();
  let member = null;
  if (targetInput) {
    const user = await resolveUser(client, guild, targetInput).catch(() => null);
    if (user) member = await resolveMember(guild, user.id).catch(() => null);
    if (!member) member = await resolveMember(guild, targetInput).catch(() => null);
  }
  if (!member) member = message.member;
  if (!member) return;

  message.channel.sendTyping().catch(() => { });

  try {
    const rankings = await getRankingsCached(guild);
    const entry = rankings.find((e) => e.userId === member.id);
    const rank = entry?.rank || 0;
    const total = rankings.length;

    const buffer = await renderRankCard({ member, guild, client, rank, total });
    const attachment = new AttachmentBuilder(buffer, { name: 'rank.jpg' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('rank_lb').setLabel('Leaderboard').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('rank_compare').setLabel('Compare').setStyle(ButtonStyle.Secondary)
    );

    const reply = await message
      .reply({
        files: [attachment],
        components: [row],
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => null);
    if (!reply) return;

    const collector = reply.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 120000,
    });
    collector.on('collect', async (i) => {
      try {
        if (i.customId === 'rank_lb') {
          const acked = await i.deferUpdate().then(() => true).catch((err) => {
            if (err?.code === 10062 || err?.code === 40060) return false;
            throw err;
          });
          if (!acked) return;
          const lbData = await renderRanksCard({
            guild,
            client,
            rankings,
            page: 1,
            invokerId: i.user.id,
          });
          await i.editReply({
            attachments: [],
            files: [new AttachmentBuilder(lbData.buffer, { name: 'ranks.jpg' })],
            components: [buildLeaderboardButtons(lbData.currentPage, lbData.totalPages)],
          });
          return;
        }
        if (i.customId === 'rank_compare') {
          if (i.user.id !== member.id) {
            const acked = await i.deferReply({ flags: MessageFlags.Ephemeral }).then(() => true).catch((err) => {
              if (err?.code === 10062 || err?.code === 40060) return false;
              throw err;
            });
            if (!acked) return;
            const clickerMember =
              guild.members.cache.get(i.user.id) ||
              (await guild.members.fetch(i.user.id).catch(() => i.member));
            const cmpBuf = await renderCompareCard({
              memberA: clickerMember,
              memberB: member,
              guild,
              client,
              rankings,
            });
            await i.editReply({ files: [new AttachmentBuilder(cmpBuf, { name: 'compare.jpg' })] });
            return;
          }

          const selectId = `cmp_pick_${i.id}`;
          const selectRow = new ActionRowBuilder().addComponents(
            new UserSelectMenuBuilder()
              .setCustomId(selectId)
              .setPlaceholder('Pick a member to compare with...')
              .setMinValues(1)
              .setMaxValues(1)
          );
          const promptMsg = await i
            .reply({
              content: 'Select a member to compare your stats against:',
              components: [selectRow],
              flags: MessageFlags.Ephemeral,
              fetchReply: true,
            })
            .catch(() => null);
          if (!promptMsg) return;

          try {
            const pick = await promptMsg.awaitMessageComponent({
              componentType: ComponentType.UserSelect,
              filter: (sel) => sel.user.id === i.user.id && sel.customId === selectId,
              time: 45000,
            });
            await pick.deferUpdate().catch(() => {});
            const targetId = pick.values[0];
            const targetMem =
              guild.members.cache.get(targetId) ||
              (await guild.members.fetch(targetId).catch(() => null));
            if (!targetMem) {
              await pick.editReply({ content: 'Could not find that member.', components: [] }).catch(() => {});
              return;
            }
            const cmpBuf = await renderCompareCard({
              memberA: member,
              memberB: targetMem,
              guild,
              client,
              rankings,
            });
            await pick.editReply({
              content: '',
              files: [new AttachmentBuilder(cmpBuf, { name: 'compare.jpg' })],
              components: [],
            }).catch(() => {});
          } catch {
            await i.editReply({ content: 'Compare timed out.', components: [] }).catch(() => {});
          }
        }
      } catch (err) {
        if (err?.code !== 10062 && err?.code !== 40060) {
          console.error('[rank button error]', err);
        }
      }
    });
    collector.on('end', () => {
      reply.edit({ components: [] }).catch(() => { });
    });
  } catch (err) {
    console.error('[RANK ERROR]', err);
    await message
      .reply({
        content: 'Failed to generate rank card.',
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => { });
  }
}

module.exports = {
  name: 'rank',
  aliases: ['ranks', 'leaderboard', 'lb', 'ranklink', 'rankunlink', 'rankgroups', 'hiderank', 'rankhide', 'setrank', 'rankset', 'compare'],
  description: 'Rank card and leaderboard',
  async execute(message, args, client, commandName) {
    const guild = message.guild;
    if (!guild) return;

    const rawCmd = (commandName || message.content.slice(1).trim().split(/\s+/)[0] || 'rank').toLowerCase();

    if (rawCmd === 'setrank' || rawCmd === 'rankset') {
      if (args[0] && ['setrank', 'rankset'].includes(String(args[0]).toLowerCase())) {
        args.shift();
      }
      const canManage = isOwner(message.author.id) || hasPermission(message, ['Administrator', 'ManageGuild']);
      if (!canManage) {
        return sendError(message, 'Missing Permission', 'You need Administrator or Manage Server permission.');
      }
      const targetInput = args[0];
      const val = args[1];
      if (!targetInput || !val) {
        return sendUsage(message, 'setrank <@user|id> <number | clear>');
      }
      const target = await resolveMember(guild, targetInput);
      if (!target) {
        return sendError(message, 'User Not Found', 'Could not resolve that user.');
      }
      const guildId = guild.id;
      const userId = target.id;
      if (String(val).toLowerCase() === 'clear') {
        const clearedRemote = serverRank.clearManualRank ? serverRank.clearManualRank(guildId, userId) : false;
        const clearedLocal = clearLocalManualOverride(guildId, userId);
        rankingsCache.delete(guildId);
        pageRenderCache.clear();
        if (clearedRemote || clearedLocal) {
          return sendAction(message, `Cleared manual rank for **${target.user.username}**.`);
        }
        return sendError(message, 'No Override', 'That user has no manual rank override.');
      }
      const num = Number(val);
      if (!Number.isInteger(num) || num < 1) {
        return sendUsage(message, 'setrank <@user|id> <number | clear>');
      }
      if (serverRank.setManualRank) serverRank.setManualRank(guildId, userId, num);
      setLocalManualOverride(guildId, userId, num);
      rankingsCache.delete(guildId);
      pageRenderCache.clear();
      return sendAction(message, `Set manual rank for **${target.user.username}** to #${num}.`);
    }

    if (rawCmd === 'ranklink') {
      if (!message.member?.permissions?.has?.('Administrator') && guild.ownerId !== message.author.id) {
        return message.reply({ content: 'Admin only.', allowedMentions: { parse: [], repliedUser: false } }).catch(() => { });
      }
      const ids = await parseUserIdsFromArgs(guild, args);
      if (ids.length < 2) {
        return message.reply({ content: 'Usage: `\'ranklink @user1 @user2 [@user3...]`', allowedMentions: { parse: [], repliedUser: false } }).catch(() => { });
      }
      const linked = serverRank.linkRankAccounts(ids);
      rankingsCache.delete(guild.id); pageRenderCache.clear();
      return message.reply({
        content: `Linked group: ${linked.map((id) => `<@${id}>`).join(', ')} (only the highest-XP account appears on \`'ranks\`).`,
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => { });
    }

    if (rawCmd === 'rankunlink') {
      if (!message.member?.permissions?.has?.('Administrator') && guild.ownerId !== message.author.id) {
        return message.reply({ content: 'Admin only.', allowedMentions: { parse: [], repliedUser: false } }).catch(() => { });
      }
      const ids = await parseUserIdsFromArgs(guild, args);
      const targetId = ids[0] || message.author.id;
      const removed = serverRank.unlinkRankAccount(targetId);
      rankingsCache.delete(guild.id); pageRenderCache.clear();
      return message.reply({
        content: removed ? `Unlinked <@${targetId}>.` : `<@${targetId}> was not in a linked group.`,
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => { });
    }

    if (rawCmd === 'rankgroups') {
      if (!message.member?.permissions?.has?.('Administrator') && guild.ownerId !== message.author.id) {
        return message.reply({ content: 'Admin only.', allowedMentions: { parse: [], repliedUser: false } }).catch(() => { });
      }
      const cfg = serverRank.getRankConfig();
      const groupLines = cfg.groups.length
        ? cfg.groups.map((g, idx) => `${idx + 1}. ${g.map((id) => `<@${id}>`).join(', ')}`).join('\n')
        : 'None';
      const hiddenLine = cfg.hidden.length ? cfg.hidden.map((id) => `<@${id}>`).join(', ') : 'None';
      const hiddenRoles = getHiddenRoles(guild.id);
      const hiddenRoleLine = hiddenRoles.length ? hiddenRoles.map((id) => `<@&${id}>`).join(', ') : 'None';
      return message.reply({
        content: `**Linked Groups:**\n${groupLines}\n\n**Hidden Accounts:**\n${hiddenLine}\n\n**Ignored Roles:**\n${hiddenRoleLine}`,
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => { });
    }

    if (rawCmd === 'hiderank') {
      const isHidden = serverRank.toggleHiddenRank(message.author.id);
      rankingsCache.delete(guild.id); pageRenderCache.clear();
      return message.reply({
        content: isHidden ? 'Your rank is now hidden from `\'ranks`.' : 'Your rank is now visible on `\'ranks`.',
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => { });
    }

    if (rawCmd === 'rankhide') {
      if (!message.member?.permissions?.has?.('Administrator') && guild.ownerId !== message.author.id) {
        return message.reply({ content: 'Admin only.', allowedMentions: { parse: [], repliedUser: false } }).catch(() => { });
      }
      const firstArg = (args[0] || '').toLowerCase();
      const isRoleSubcmd = firstArg === 'role' || /^<@&\d+>$/.test(args[0] || '');
      if (isRoleSubcmd) {
        const roleArgs = firstArg === 'role' ? args.slice(1) : args;
        if (!roleArgs.length) {
          return message.reply({
            content: 'Usage: `\'rankhide role @role` or `\'rankhide role <role name>`',
            allowedMentions: { parse: [], repliedUser: false },
          }).catch(() => { });
        }
        const role = await resolveRoleFromArgs(guild, roleArgs);
        if (!role) {
          return message.reply({
            content: `Could not find role matching \`${roleArgs.join(' ')}\`.`,
            allowedMentions: { parse: [], repliedUser: false },
          }).catch(() => { });
        }
        const isIgnored = toggleHiddenRole(guild.id, role.id);
        rankingsCache.delete(guild.id); pageRenderCache.clear();
        return message.reply({
          content: isIgnored
            ? `Ignored <@&${role.id}> in \`'ranks\` & \`'rank\`.`
            : `Stopped ignoring <@&${role.id}> in \`'ranks\` & \`'rank\`.`,
          allowedMentions: { parse: [], repliedUser: false },
        }).catch(() => { });
      }
      const ids = await parseUserIdsFromArgs(guild, args);
      if (!ids[0]) {
        return message.reply({
          content: 'Usage: `\'rankhide @user` or `\'rankhide role @role`',
          allowedMentions: { parse: [], repliedUser: false },
        }).catch(() => { });
      }
      const isHidden = serverRank.toggleHiddenRank(ids[0]);
      rankingsCache.delete(guild.id); pageRenderCache.clear();
      return message.reply({
        content: isHidden ? `Hidden <@${ids[0]}> from \`'ranks\`.` : `Restored <@${ids[0]}> to \`'ranks\`.`,
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => { });
    }

    if (rawCmd === 'compare') {
      const ids = await parseUserIdsFromArgs(guild, args);
      let memA = message.member;
      let memB = null;
      if (ids.length >= 2) {
        memA = guild.members.cache.get(ids[0]) || (await guild.members.fetch(ids[0]).catch(() => message.member));
        memB = guild.members.cache.get(ids[1]) || (await guild.members.fetch(ids[1]).catch(() => null));
      } else if (ids.length === 1) {
        memB = guild.members.cache.get(ids[0]) || (await guild.members.fetch(ids[0]).catch(() => null));
      }
      if (!memB) {
        return message.reply({
          content: "Usage: `'compare @user` or `'compare @user1 @user2`",
          allowedMentions: { parse: [], repliedUser: false },
        }).catch(() => {});
      }
      message.channel.sendTyping().catch(() => {});
      const rankings = await getRankingsCached(guild);
      const cmpBuf = await renderCompareCard({ memberA: memA, memberB: memB, guild, client, rankings });
      return message.reply({
        files: [new AttachmentBuilder(cmpBuf, { name: 'compare.jpg' })],
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => {});
    }

    if (rawCmd === 'ranks' || rawCmd === 'leaderboard' || rawCmd === 'lb') {
      return handleLeaderboard(message, client);
    }

    return handleRank(message, args, client);
  },
};