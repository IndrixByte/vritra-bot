const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { GlobalFonts, createCanvas, loadImage } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const sharp = require('sharp');
const { resolveMember } = require('../utils/resolve.js');
const { getTitle, normalizeFancyText, OWNER_DEFAULT_TITLE, OWNER_DEFAULT_COLOR, DEFAULT_COLOR } = require('../utils/titles.js');
const activityService = require('../services/activityService.js');

const AI_TTL = 30 * 60 * 1000;
const IMAGE_TTL = 5 * 60 * 1000;
const MEMBER_FETCH_TTL = 600000;
const aiCache = new Map();
const imageCache = new Map();
const bgCache = new Map();
const inFlightImages = new Map();
const templateCache = new Map();
const lastRoleFetch = new Map();

const W = 840;
const H = 472;
const SCALE = 2;
const CW = W * SCALE;
const CH = H * SCALE;

const FONT_CANDIDATES = [
  ['/System/Library/Fonts/SFNS.ttf', 'SFPro'],
  ['/System/Library/Fonts/Supplemental/Arial Unicode.ttf', 'ArialUnicode'],
  ['/System/Library/Fonts/Helvetica.ttc', 'HelveticaFallback'],
  ['/System/Library/Fonts/Avenir Next.ttc', 'AvenirNext'],
];
const REGISTERED_FONTS = [];
for (const [fontPath, family] of FONT_CANDIDATES) {
  try {
    if (fs.existsSync(fontPath)) {
      GlobalFonts.registerFromPath(fontPath, family);
      REGISTERED_FONTS.push(family);
    }
  } catch {}
}
const FONT_STACK = REGISTERED_FONTS.length ? REGISTERED_FONTS.join(', ') : 'SFPro, sans-serif';

function getCache(map, key) {
  const entry = map.get(key);
  if (entry && entry.expiry > Date.now()) return entry.value;
  if (entry) map.delete(key);
  return null;
}

function setCache(map, key, value, ttl) {
  map.set(key, { value, expiry: Date.now() + ttl });
}

function sanitize(s) {
  return String(s || '')
    .normalize('NFKC')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function sanitizeDisplayName(rawName, fallbackUsername = 'user') {
  const norm = (typeof normalizeFancyText === 'function' ? normalizeFancyText(rawName || '') : rawName) || '';
  const cleaned = norm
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
    return sanitize(fallbackUsername) || 'user';
  }
  return cleaned;
}

function isCommandContent(content) {
  const c = String(content || '').trim();
  return c.startsWith("'") || c.startsWith('/');
}

function fitText(ctx, text, maxWidth, maxFont, minFont, weight = 'bold') {
  let size = maxFont;
  while (size > minFont) {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    if (ctx.measureText(String(text)).width <= maxWidth) return size;
    size--;
  }
  ctx.font = `${weight} ${minFont}px ${FONT_STACK}`;
  return minFont;
}

function wrapText(ctx, text, maxWidth, maxFont, minFont, weight = 'normal', maxLines = 2) {
  let size = maxFont;
  let best = { lines: [String(text)], size: minFont };
  while (size >= minFont) {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    let overflowed = false;
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length >= maxLines) {
          overflowed = true;
          break;
        }
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    } else if (current) {
      overflowed = true;
    }
    if (!overflowed && lines.length <= maxLines) {
      return { lines, size };
    }
    best = { lines: lines.slice(0, maxLines), size };
    size--;
  }
  return best;
}

async function fetchImage(url, timeout = 2000) {
  if (!url) return null;
  const cached = getCache(imageCache, url);
  if (cached) return cached;
  if (inFlightImages.has(url)) return inFlightImages.get(url);
  const job = (async () => {
    try {
      const resp = await axios.get(url, { responseType: 'arraybuffer', timeout });
      const buf = Buffer.from(resp.data);
      setCache(imageCache, url, buf, IMAGE_TTL);
      return buf;
    } catch {
      return null;
    } finally {
      inFlightImages.delete(url);
    }
  })();
  inFlightImages.set(url, job);
  return job;
}

async function getWrappedTemplate() {
  if (templateCache.has('wrapped')) return templateCache.get('wrapped');
  const baseDir = path.resolve(__dirname, '..', '..', 'assets');
  for (const filename of ['wrapped_template.jpg', 'wrapped_template.png', 'wrapped_template.jpeg', 'wrapped_template.webp', 'wrapped.jpg', 'wrapped.png', 'wrapped.jpeg']) {
    const filePath = path.join(baseDir, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const buf = await sharp(filePath).resize(CW, CH, { fit: 'fill' }).png().toBuffer();
      const img = await loadImage(buf);
      templateCache.set('wrapped', img);
      return img;
    } catch (err) {
      console.warn(`Failed to load wrapped template ${filename}:`, err.message);
    }
  }
  console.warn(`[WRAPPED] No wrapped_template.{jpg,png,jpeg} found in ${baseDir}`);
  return null;
}

async function processBackground(buf, isBanner = true, cacheKey = null) {
  if (cacheKey) {
    const cached = getCache(bgCache, cacheKey);
    if (cached) return cached;
  }
  const out = await sharp(buf)
    .resize(840, 472, { fit: 'cover', kernel: 'lanczos3' })
    .blur(isBanner ? 1.2 : 2.6)
    .modulate({ brightness: 0.78, saturation: 1.15 })
    .png()
    .toBuffer();
  const img = await loadImage(out);
  if (cacheKey) setCache(bgCache, cacheKey, img, IMAGE_TTL);
  return img;
}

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

function lightenHex(hex, amount = 0.35) {
  const [r, g, b] = hexToRgb(hex);
  const lr = Math.min(255, Math.round(r + (255 - r) * amount));
  const lg = Math.min(255, Math.round(g + (255 - g) * amount));
  const lb = Math.min(255, Math.round(b + (255 - b) * amount));
  return `rgb(${lr}, ${lg}, ${lb})`;
}

function intToHex(n, allowZero = false) {
  if (n === null || n === undefined) return null;
  if (typeof n === 'string') return n.startsWith('#') ? n : '#' + n;
  if (typeof n !== 'number') return null;
  if (!allowZero && n === 0) return null;
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

function getRoleGradientColors(member, fallbackHex = '#38BDF8') {
  const guildRoles = member?.guild?.roles?.cache;
  const roles = [...(member?.roles?.cache?.values?.() || [])]
    .map((r) => (r && guildRoles?.get(r.id)) || r)
    .filter((r) => {
      if (!r) return false;
      const p = r.colors?.primaryColor ?? r.colors?.primary_color ?? r.color ?? 0;
      return Boolean(p && p !== 0);
    })
    .sort((a, b) => b.position - a.position);

  const topRole = roles[0];
  const rc = topRole?.colors || {};
  const primary =
    intToHex(rc.primaryColor ?? rc.primary_color, false) ||
    (topRole?.hexColor && topRole.hexColor !== '#000000' ? topRole.hexColor : null) ||
    (member?.displayHexColor && member.displayHexColor !== '#000000' ? member.displayHexColor : null) ||
    fallbackHex;

  const secondary =
    intToHex(rc.secondaryColor ?? rc.secondary_color, true) ||
    lightenHex(primary, 0.38);

  const tertiary = intToHex(rc.tertiaryColor ?? rc.tertiary_color, true);

  return {
    primary,
    secondary,
    tertiary,
    hasRoleColor: Boolean(topRole || (member?.displayHexColor && member.displayHexColor !== '#000000')),
  };
}

function toTitleCase(str) {
  return String(str || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const USED_TITLES_PATH = path.resolve(__dirname, '..', '..', 'data', 'wrapped_used_titles.json');
const usedTitlesMem = new Map();

function readUsedTitlesMap() {
  try {
    if (!fs.existsSync(USED_TITLES_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(USED_TITLES_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getUsedTitlesSet(guildId) {
  if (!usedTitlesMem.has(guildId)) {
    const list = readUsedTitlesMap()[guildId];
    const set = new Set(Array.isArray(list) ? list.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : []);
    usedTitlesMem.set(guildId, set);
  }
  return usedTitlesMem.get(guildId);
}

function recordUsedTitle(guildId, title) {
  const clean = String(title || '').trim();
  if (!clean) return;
  const lower = clean.toLowerCase();
  const memSet = getUsedTitlesSet(guildId);
  memSet.add(lower);

  const map = readUsedTitlesMap();
  const list = Array.isArray(map[guildId]) ? map[guildId] : [];
  if (!list.some((t) => String(t).trim().toLowerCase() === lower)) {
    list.push(clean);
    if (list.length > 500) list.splice(0, list.length - 500);
    map[guildId] = list;
    try {
      fs.mkdirSync(path.dirname(USED_TITLES_PATH), { recursive: true });
      fs.writeFileSync(USED_TITLES_PATH, JSON.stringify(map, null, 2), 'utf8');
    } catch {}
  }
}

function isForbiddenTitle(title, usedSet) {
  const t = String(title || '').trim();
  if (!t || t.length < 3) return true;
  const low = t.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, ' ').trim();
  if (!low) return true;
  if (/\b(?:main\s*chat|chat\s*main|quiet\s*force|silent\s*lurker|high\s*impact\s*presence)\b/i.test(low)) {
    return true;
  }
  // Ban exact "Protagonist" / "Main Character" (with optional "the"/"energy"), while allowing funny spins like "Protagonist Successor"
  if (/^(?:the\s+)?protagonist$/i.test(low)) return true;
  if (/^(?:the\s+)?main\s+character(?:\s+energy)?$/i.test(low)) return true;
  if (usedSet && usedSet.has(t.toLowerCase())) return true;
  return false;
}

function pickFunFallback(messagesCount, daysInServer, msgsPerDay, rank, usedSet = new Set(), userId = '0') {
  const pace = parseFloat(msgsPerDay) || 0;
  const highPace = [
    { archetype: 'Keyboard Overlord', topVibe: 'Relentless', summary: 'Typing faster than the server can read.' },
    { archetype: 'Protagonist Successor', topVibe: 'Unfiltered', summary: 'Next in line to carry the chat on pure chaos.' },
    { archetype: 'Chronically Online', topVibe: 'Menace', summary: 'Has never once closed Discord on purpose.' },
    { archetype: 'Plot Twist Merchant', topVibe: 'Unhinged', summary: 'Hijacks normal threads and turns them into lore.' },
    { archetype: 'Chaos Coordinator', topVibe: 'Electric', summary: 'Fueling every unhinged conversation at 2 AM.' },
  ];
  const quietPool = [
    { archetype: 'Phantom Observer', topVibe: 'Cryptic', summary: 'Watches everything, speaks only when the lore demands it.' },
    { archetype: 'Sleepy Legend', topVibe: 'Lowkey', summary: 'Drops one message a week and vanishes into the mist.' },
    { archetype: 'Backup Protagonist', topVibe: 'Stealthy', summary: 'Waiting in the shadows until the plot needs saving.' },
    { archetype: 'Lurk Specialist', topVibe: 'Mysterious', summary: 'Reads every single drama without leaving a trace.' },
  ];
  const generalPool = [
    { archetype: 'Certified Wildcard', topVibe: 'Chaotic', summary: 'Shows up unannounced and shifts the entire vibe.' },
    { archetype: 'Ping Magnet', topVibe: 'Iconic', summary: 'Always in the middle of whatever just happened.' },
    { archetype: 'Side-Quest Specialist', topVibe: 'Unhinged', summary: 'Turns normal conversations into sudden plot twists.' },
    { archetype: 'NPC With Lore', topVibe: 'Cryptic', summary: 'Casually drops backstory nobody was ready for.' },
    { archetype: 'Unpaid Server Mascot', topVibe: 'Goated', summary: 'Carrying the server vibes for zero compensation.' },
    { archetype: 'Meme Sommelier', topVibe: 'Feral', summary: 'Always has the exact cursed reaction ready.' },
    { archetype: 'Final Boss Intern', topVibe: 'Ambitious', summary: 'Training to overthrow the server hierarchy.' },
    { archetype: 'Vibe Saboteur', topVibe: 'Menace', summary: 'One message away from derailing the whole channel.' },
    { archetype: 'Lore Keeper', topVibe: 'Sharp', summary: 'Remembers every screenshot from six months ago.' },
    { archetype: 'Midnight Rambler', topVibe: 'Nocturnal', summary: 'Peaks exclusively when everyone else should be asleep.' },
  ];

  const primaryPool = pace >= 15 ? highPace : (daysInServer >= 90 && messagesCount < 300 ? quietPool : generalPool);
  const allPools = [...primaryPool, ...generalPool, ...highPace, ...quietPool];
  const available = primaryPool.filter((p) => !isForbiddenTitle(p.archetype, usedSet));
  const pool = available.length ? available : allPools.filter((p) => !isForbiddenTitle(p.archetype, usedSet));
  if (pool.length) {
    const uidNum = parseInt(String(userId).slice(-6) || '0', 10) || 0;
    const idx = Math.abs(uidNum + (messagesCount * 7) + (daysInServer * 3) + (rank || 1)) % pool.length;
    return pool[idx];
  }
  const base = primaryPool[Math.abs((messagesCount * 7) + (daysInServer * 3) + (rank || 1)) % primaryPool.length];
  return { ...base, archetype: `${base.archetype} II` };
}

function hexToRgb(hex) {
  const m = String(hex || '#22D3EE').replace('#', '').match(/.{2}/g);
  if (!m) return [34, 211, 238];
  return m.map((v) => parseInt(v, 16));
}

function getMemberBadge(member, percentile) {
  const perms = member?.permissions;
  if (member?.guild?.ownerId === member?.id) {
    return { label: 'OWNER', color: '#FACC15' };
  }
  if (perms?.has?.('Administrator')) {
    return { label: 'ADMIN', color: '#FACC15' };
  }
  if (
    perms?.has?.('ManageGuild') ||
    perms?.has?.('BanMembers') ||
    perms?.has?.('KickMembers') ||
    perms?.has?.('ManageRoles') ||
    perms?.has?.('ModerateMembers')
  ) {
    return { label: 'MOD', color: '#38BDF8' };
  }
  if (percentile > 0 && percentile <= 5) {
    return { label: `TOP ${percentile}%`, color: '#38BDF8' };
  }
  const cache = member?.roles?.cache;
  let bestLvl = 0;
  if (cache) {
    for (const r of cache.values()) {
      const m = String(r?.name || '').match(/\b(?:level|lvl)\s*[:#-]?\s*(\d+)\b/i);
      if (m) bestLvl = Math.max(bestLvl, parseInt(m[1], 10));
    }
  }
  if (bestLvl > 0) return { label: `LEVEL ${bestLvl}`, color: '#C084FC' };
  return { label: 'MEMBER', color: '#A5B4FC' };
}

async function renderCanvas(
  ctx,
  {
    bannerBuf,
    avatarBuf,
    decoBuf,
    fetchedMember,
    fetchedUser,
    messagesCount,
    rank,
    percentile,
    daysInServer,
    msgsPerDay,
    joinedMonthYear,
    archetype,
    topVibe,
    summary,
    isOwner = false,
    titleObj = null,
  }
) {
  const rolePalette = getRoleGradientColors(fetchedMember, titleObj?.color || (isOwner ? OWNER_DEFAULT_COLOR : '#38BDF8'));
  const gradStart = rolePalette.hasRoleColor ? rolePalette.primary : '#FFFFFF';
  const gradMid = rolePalette.hasRoleColor ? (rolePalette.tertiary ? rolePalette.secondary : rolePalette.primary) : (titleObj?.color || '#38BDF8');
  const gradEnd = rolePalette.hasRoleColor ? (rolePalette.tertiary || rolePalette.secondary) : '#C084FC';
  const titleText = titleObj?.title || (isOwner ? OWNER_DEFAULT_TITLE : archetype);

  ctx.save();
  roundRect(ctx, 0, 0, W, H, 20);
  ctx.clip();

  // 1. Smooth blurred server banner (or avatar fallback)
  const sourceBuf = bannerBuf || avatarBuf;
  if (sourceBuf) {
    try {
      const bgImg = await processBackground(sourceBuf, Boolean(bannerBuf), `${fetchedUser.id}:${Boolean(bannerBuf)}`);
      ctx.drawImage(bgImg, 0, 0, W, H);
    } catch {
      ctx.fillStyle = '#070A12';
      ctx.fillRect(0, 0, W, H);
    }
  } else {
    ctx.fillStyle = '#070A12';
    ctx.fillRect(0, 0, W, H);
  }

  // Light glass scrim so banner/avatar stays vibrant & clear behind frosted cards
  const scrim = ctx.createLinearGradient(0, 0, W, H);
  scrim.addColorStop(0, 'rgba(7, 10, 18, 0.12)');
  scrim.addColorStop(1, 'rgba(6, 8, 16, 0.30)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, W, H);

  // Subtle Vritra cyan/purple ambient corner tint (never hides the banner)
  const tlGlow = ctx.createRadialGradient(0, 0, 10, 0, 0, 380);
  tlGlow.addColorStop(0, 'rgba(34, 211, 238, 0.14)');
  tlGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = tlGlow;
  ctx.fillRect(0, 0, W, H);

  const brGlow = ctx.createRadialGradient(W, H, 10, W, H, 400);
  brGlow.addColorStop(0, 'rgba(168, 85, 247, 0.16)');
  brGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = brGlow;
  ctx.fillRect(0, 0, W, H);

  // 2. TOP HEADER (no heavy box, clean minimal strip)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 12px ${FONT_STACK}`;
  ctx.letterSpacing = '2.2px';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.fillText('VRITRA  •  2026 WRAPPED', 36, 44);
  ctx.letterSpacing = '0px';

  const leftLabel = sanitize(isOwner ? 'PROTAGONIST' : rank ? `RANK #${rank}` : 'UNRANKED');
  const rightLabel = sanitize(isOwner ? (rank ? `RANK #${rank}` : 'OWNER') : `TOP ${percentile || 1}%`);
  ctx.font = `bold 11px ${FONT_STACK}`;
  ctx.letterSpacing = '1.2px';
  const w1 = ctx.measureText(leftLabel).width;
  const w2 = ctx.measureText(rightLabel).width;
  const pillW = w1 + w2 + 42;
  const pillH = 26;
  const pillX = 804 - pillW;
  const pillY = 44 - pillH / 2;

  ctx.fillStyle = 'rgba(10, 14, 26, 0.60)';
  roundRect(ctx, pillX, pillY, pillW, pillH, 13);
  ctx.fill();
  const hdrPillGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
  hdrPillGrad.addColorStop(0, '#22D3EE');
  hdrPillGrad.addColorStop(1, '#A855F7');
  ctx.strokeStyle = hdrPillGrad;
  ctx.lineWidth = 1.2;
  roundRect(ctx, pillX, pillY, pillW, pillH, 13);
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(leftLabel, pillX + 14, 44);
  ctx.beginPath();
  ctx.arc(pillX + 14 + w1 + 7, 44, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#22D3EE';
  ctx.fill();
  ctx.fillStyle = '#E2E8F0';
  ctx.fillText(rightLabel, pillX + 14 + w1 + 14, 44);
  ctx.letterSpacing = '0px';

  // 3. LEFT PROFILE GLASS CARD (x: 36..270, y: 88..430)
  const cardX = 36;
  const cardY = 88;
  const cardW = 234;
  const cardH = 342;
  const cardCX = cardX + cardW / 2;

  const cardFill = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardFill.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  cardFill.addColorStop(0.35, 'rgba(14, 18, 32, 0.48)');
  cardFill.addColorStop(1, 'rgba(8, 10, 20, 0.62)');
  ctx.fillStyle = cardFill;
  roundRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fill();

  const cardBorder = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardBorder.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  cardBorder.addColorStop(0.5, 'rgba(34, 211, 238, 0.35)');
  cardBorder.addColorStop(1, 'rgba(168, 85, 247, 0.35)');
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 1.1;
  roundRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.stroke();

  // Avatar + Decoration
  const avSize = 78;
  const avX = cardCX - avSize / 2;
  const avY = 114;
  const avR = 14;

  if (avatarBuf) {
    try {
      const avImg = await loadImage(avatarBuf);
      ctx.save();
      roundRect(ctx, avX, avY, avSize, avSize, avR);
      ctx.clip();
      ctx.drawImage(avImg, avX, avY, avSize, avSize);
      ctx.restore();
    } catch {}
  }

  const avBorder = ctx.createLinearGradient(avX, avY, avX + avSize, avY + avSize);
  avBorder.addColorStop(0, '#22D3EE');
  avBorder.addColorStop(1, '#A855F7');
  ctx.strokeStyle = avBorder;
  ctx.lineWidth = 1.5;
  roundRect(ctx, avX, avY, avSize, avSize, avR);
  ctx.stroke();

  if (decoBuf) {
    try {
      const decoImg = await loadImage(decoBuf);
      const decoSize = avSize * 1.24;
      const decoX = avX + (avSize - decoSize) / 2;
      const decoY = avY + (avSize - decoSize) / 2;
      ctx.drawImage(decoImg, decoX, decoY, decoSize, decoSize);
    } catch {}
  }

  // Display name & @username
  const dn = sanitizeDisplayName(
    fetchedMember.displayName || fetchedUser.globalName || fetchedUser.username,
    fetchedUser.username
  );
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const dnSize = fitText(ctx, dn, cardW - 32, 23, 15, 'bold');
  ctx.font = `bold ${dnSize}px ${FONT_STACK}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(dn, cardCX, 224);

  const un = sanitize(`@${fetchedUser.username}`);
  ctx.font = `13px ${FONT_STACK}`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(un, cardCX, 248);

  // Staff / Activity badge
  const badge = getMemberBadge(fetchedMember, percentile);
  ctx.font = `bold 11px ${FONT_STACK}`;
  ctx.letterSpacing = '1.2px';
  const bW = Math.min(cardW - 44, ctx.measureText(badge.label).width + 28);
  const bH = 24;
  const bX = cardCX - bW / 2;
  const bY = 274;
  ctx.fillStyle = 'rgba(10, 14, 26, 0.70)';
  roundRect(ctx, bX, bY, bW, bH, 12);
  ctx.fill();
  ctx.strokeStyle = badge.color;
  ctx.lineWidth = 1;
  roundRect(ctx, bX, bY, bW, bH, 12);
  ctx.stroke();
  ctx.fillStyle = badge.color;
  ctx.fillText(badge.label, cardCX, bY + bH / 2 + 0.5);
  ctx.letterSpacing = '0px';

  // Lower-left micro-stats (PACE + JOINED)
  const divGrad = ctx.createLinearGradient(cardX + 24, 0, cardX + cardW - 24, 0);
  divGrad.addColorStop(0, 'rgba(255,255,255,0)');
  divGrad.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  divGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = divGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cardX + 24, 326);
  ctx.lineTo(cardX + cardW - 24, 326);
  ctx.stroke();

  const leftStatX = cardX + cardW * 0.28;
  const rightStatX = cardX + cardW * 0.72;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `bold 16px ${FONT_STACK}`;
  ctx.fillText(`${msgsPerDay}/d`, leftStatX, 362);
  ctx.fillText(joinedMonthYear || '2026', rightStatX, 362);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `bold 9px ${FONT_STACK}`;
  ctx.letterSpacing = '1.4px';
  ctx.fillText('PACE', leftStatX, 384);
  ctx.fillText('JOINED', rightStatX, 384);
  ctx.letterSpacing = '0px';

  // 4. RIGHT HERO AREA (open over blurred banner, zero overlap)
  const heroX = 296;
  const heroMaxW = 504;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#38BDF8';
  ctx.font = `bold 10.5px ${FONT_STACK}`;
  ctx.letterSpacing = '2.4px';
  ctx.fillText('SERVER ARCHETYPE', heroX, 108);
  ctx.letterSpacing = '0px';

  const barGrad = ctx.createLinearGradient(heroX, 0, heroX + 42, 0);
  barGrad.addColorStop(0, gradMid);
  barGrad.addColorStop(1, gradEnd);
  ctx.fillStyle = barGrad;
  roundRect(ctx, heroX, 120, 38, 2.5, 1.25);
  ctx.fill();

  const archWrap = wrapText(ctx, titleText, heroMaxW, 32, 21, 'bold', 2);
  const archLineH = Math.round(archWrap.size * 1.14);
  let ay = archWrap.lines.length === 1 ? 140 : 134;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 12;
  ctx.textBaseline = 'top';
  for (const line of archWrap.lines) {
    ctx.font = `bold ${archWrap.size}px ${FONT_STACK}`;
    const lineW = Math.max(120, ctx.measureText(line).width);
    const headlineGrad = ctx.createLinearGradient(heroX, ay, heroX + lineW, ay);
    headlineGrad.addColorStop(0, gradStart);
    headlineGrad.addColorStop(0.5, gradMid);
    headlineGrad.addColorStop(1, gradEnd);
    ctx.fillStyle = headlineGrad;
    ctx.fillText(line, heroX, ay);
    if (gradEnd === '#000000') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 0.7;
      ctx.strokeText(line, heroX, ay);
    }
    ay += archLineH;
  }
  ctx.restore();

  const sumWrap = wrapText(ctx, summary, heroMaxW, 13.5, 11, 'normal', 2);
  ctx.fillStyle = '#E2E8F0';
  ay += archWrap.lines.length === 1 ? 10 : 6;
  for (const line of sumWrap.lines) {
    if (ay + 15 > 234) break;
    ctx.font = `${sumWrap.size}px ${FONT_STACK}`;
    ctx.fillText(line, heroX, ay);
    ay += 16;
  }

  // 5. RIGHT 2x2 STAT TILES (clean dark glass + bottom cyan/purple accent strip)
  const tileW = 245;
  const tileH = 80;
  const tiles = [
    { x: 294, y: 252, value: messagesCount.toLocaleString(), sub: 'MESSAGES' },
    { x: 559, y: 252, value: `${daysInServer}d`, sub: 'DAYS ACTIVE' },
    { x: 294, y: 350, value: rank ? `#${rank}` : 'Unranked', sub: 'SERVER RANK' },
    { x: 559, y: 350, value: topVibe, sub: 'PEAK VIBE' },
  ];

  for (const tile of tiles) {
    const tileFill = ctx.createLinearGradient(tile.x, tile.y, tile.x, tile.y + tileH);
    tileFill.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
    tileFill.addColorStop(0.45, 'rgba(12, 16, 30, 0.50)');
    tileFill.addColorStop(1, 'rgba(8, 10, 20, 0.62)');
    ctx.fillStyle = tileFill;
    roundRect(ctx, tile.x, tile.y, tileW, tileH, 14);
    ctx.fill();

    const tileBorder = ctx.createLinearGradient(tile.x, tile.y, tile.x + tileW, tile.y + tileH);
    tileBorder.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    tileBorder.addColorStop(1, 'rgba(255, 255, 255, 0.06)');
    ctx.strokeStyle = tileBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, tile.x, tile.y, tileW, tileH, 14);
    ctx.stroke();

    // Signature bottom gradient accent line clipped to tile bottom
    ctx.save();
    roundRect(ctx, tile.x, tile.y, tileW, tileH, 14);
    ctx.clip();
    const bottomAccent = ctx.createLinearGradient(tile.x, 0, tile.x + tileW, 0);
    bottomAccent.addColorStop(0, '#22D3EE');
    bottomAccent.addColorStop(1, '#A855F7');
    ctx.fillStyle = bottomAccent;
    ctx.fillRect(tile.x, tile.y + tileH - 2.2, tileW, 2.2);
    ctx.restore();

    const cx = tile.x + tileW / 2;
    const cy = tile.y + tileH / 2;
    const valStr = sanitize(tile.value);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const vSize = fitText(ctx, valStr, tileW - 28, 23, 13, 'bold');
    ctx.font = `bold ${vSize}px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(valStr, cx, cy - 10);

    ctx.fillStyle = '#94A3B8';
    ctx.font = `bold 9.5px ${FONT_STACK}`;
    ctx.letterSpacing = '2px';
    ctx.fillText(tile.sub, cx, cy + 15);
    ctx.letterSpacing = '0px';
  }

  ctx.restore();
}

module.exports = {
  name: 'wrapped',
  aliases: ['wrap', 'recap'],
  category: 'Fun',
  async execute(message, args, client) {
    if (args[0] && ['ranks', 'rank'].includes(String(args[0]).toLowerCase())) {
      args.shift();
      let t = message.member;
      if (args.length) {
        const m = await resolveMember(message.guild, args.join(' '));
        if (m) t = m;
      }
      if (!t) t = message.member;
      const guildId = message.guild.id;
      const userId = t.id;
      const messagesCount = activityService.getMessages(guildId, userId) || 0;
      const rank = activityService.getMessageRank(guildId, userId) || 0;
      const tier = typeof getWrappedTier === 'function' ? getWrappedTier(messagesCount, rank) : { name: 'Member' };
      const next = typeof nextTierThreshold === 'function' ? nextTierThreshold(messagesCount, rank) : null;
      const embed = new EmbedBuilder()
        .setColor(0x2B2D31)
        .setTitle(`${t.user.username}'s Wrapped Tier`)
        .setDescription(`**${tier.name}** • ${messagesCount.toLocaleString()} messages • #${rank || 'Unranked'}`)
        .addFields({
          name: 'Next Tier',
          value: next ? `${next.name} (${next.need} more msgs)` : 'Max tier reached',
          inline: false,
        });
      return message.reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } }).catch(() => {});
    }

    let target = message.member;
    if (args[0]) {
      const m = await resolveMember(message.guild, args.join(' '));
      if (m) target = m;
    }
    if (!target) target = message.member;

    const guildId = message.guild.id;
    const userId = target.id;
    const ownerIds = (process.env.OWNER_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const isOwner = ownerIds.includes(target.id);
    const cacheKey = `${guildId}:${userId}`;
    const forceRefresh = args.includes('refresh') || args.includes('-r');

    message.channel.sendTyping().catch(() => {});

    const titleObj = getTitle(guildId, userId);
    const messagesCount = activityService.getMessages(guildId, userId) || 0;
    const rank = activityService.getMessageRank(guildId, userId) || 0;
    const leaderboard = activityService.getMessageLeaderboard(guildId) || [];
    const totalTracked = leaderboard.length;
    const percentile = totalTracked > 0 ? Math.max(1, Math.round((rank / totalTracked) * 100)) : 0;

    const cachedAI = !forceRefresh ? getCache(aiCache, cacheKey) : null;
    const needRolesFetch = !lastRoleFetch.has(guildId) || Date.now() - lastRoleFetch.get(guildId) > MEMBER_FETCH_TTL;
    if (needRolesFetch) lastRoleFetch.set(guildId, Date.now());

    // Fetch member, user, roles (if stale), and channel context in parallel
    const [fetchedMember, fetchedUser, , channelMessages] = await Promise.all([
      target.fetch(true).catch(() => target),
      target.user.fetch(true).catch(() => target.user),
      needRolesFetch ? message.guild.roles.fetch().catch(() => {}) : Promise.resolve(),
      !cachedAI && process.env.GEMINI_API_KEY
        ? message.channel.messages.fetch({ limit: 50 }).catch(() => null)
        : Promise.resolve(null),
    ]);

    const joinedAt = fetchedMember.joinedAt || target.joinedAt || new Date();
    const daysInServer = Math.max(1, Math.floor((Date.now() - joinedAt.getTime()) / (1000 * 60 * 60 * 24)));
    const msgsPerDay = (messagesCount / daysInServer).toFixed(1);
    const joinedMonthYear = joinedAt.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

    const avatarUrl = fetchedMember.displayAvatarURL({ extension: 'png', size: 512 });
    const decoUrl = fetchedUser?.avatarDecorationURL?.({ extension: 'png', size: 256 }) || null;
    let bannerUrl = null;
    try {
      bannerUrl =
        fetchedMember.bannerURL({ extension: 'png', size: 1024 }) ||
        fetchedUser.bannerURL({ extension: 'png', size: 1024 });
    } catch {
      bannerUrl = fetchedUser.bannerURL({ extension: 'png', size: 1024 });
    }

    const usedSet = getUsedTitlesSet(guildId);
    const fb = pickFunFallback(messagesCount, daysInServer, msgsPerDay, rank, usedSet, userId);
    const validCachedAI = cachedAI && !isForbiddenTitle(cachedAI.archetype, null) ? cachedAI : null;
    let archetype = validCachedAI?.archetype || fb.archetype;
    let topVibe = validCachedAI?.topVibe || fb.topVibe;
    let summary = validCachedAI?.summary || fb.summary;

    const aiPromise = !validCachedAI && !titleObj && !isOwner && process.env.GEMINI_API_KEY
      ? (async () => {
          const ownMsgs = [];
          const pingMsgs = [];
          for (const m of (channelMessages ?? []).values()) {
            if (!m.content || !m.content.trim() || isCommandContent(m.content)) continue;
            if (m.author?.id === userId && ownMsgs.length < 15) {
              ownMsgs.push(sanitize(m.content.slice(0, 110)));
            } else if (
              m.author?.id !== userId &&
              !m.author?.bot &&
              (m.mentions?.users?.has(userId) || m.mentions?.repliedUser?.id === userId) &&
              pingMsgs.length < 10
            ) {
              pingMsgs.push(sanitize(m.content.replace(/<@!?\d+>/g, '@user').slice(0, 110)));
            }
            if (ownMsgs.length >= 15 && pingMsgs.length >= 10) break;
          }
          try {
            const recentUsed = [...usedSet].slice(-50).join(', ');
            const prompt = `Write a Spotify-Wrapped style recap for a Discord user. Give a unique, funny, punchy 2-4 word title grounded in their messages OR why people ping/reply to them. NEVER use generic or channel-name titles like "Main Chat", "Quiet Force", "Silent Lurker", or "High Impact Presence". NEVER use the exact title "Protagonist" or "Main Character" (funny twists like "Protagonist Successor" or "Backup Protagonist" are allowed).${recentUsed ? ` NEVER reuse any of these already-used titles: ${recentUsed}.` : ''} Stats: ${messagesCount} total messages, rank #${rank} of ${totalTracked} tracked (Top ${percentile}%), ~${msgsPerDay}/day, in server ${daysInServer} days. Their messages: ${ownMsgs.length ? ownMsgs.join(' | ') : 'none in this channel'}. Messages where people pinged/replied to them: ${pingMsgs.length ? pingMsgs.join(' | ') : 'none in this channel'}. Return strict JSON only: {"archetype":"2-4 word fun title","topVibe":"1-2 word Title Case vibe","summary":"one sharp 8-12 word line about their chat energy"}`;
            let json = null;
            for (const model of ['gemini-3.5-flash-lite', 'gemini-3.8-flash']) {
              const controller = new AbortController();
              const t = setTimeout(() => controller.abort(), 4500);
              try {
                const res = await fetch(
                  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
                  {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      contents: [{ parts: [{ text: prompt }] }],
                      generationConfig: { maxOutputTokens: 120, temperature: 0.95 },
                    }),
                    signal: controller.signal,
                  }
                );
                clearTimeout(t);
                const data = await res.json();
                if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
                  json = data;
                  break;
                }
                console.warn(`[WRAPPED AI] ${model} failed:`, data?.error?.message || res.status);
              } catch (e) {
                clearTimeout(t);
                console.warn(`[WRAPPED AI] ${model} error:`, e?.message || e);
              }
            }
            const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const mt = text.match(/\{[\s\S]*\}/);
            if (mt) {
              const obj = JSON.parse(mt[0]);
              const candidate = toTitleCase(sanitize(obj.archetype || ''));
              if (!isForbiddenTitle(candidate, usedSet)) {
                archetype = candidate;
                topVibe = toTitleCase(sanitize(obj.topVibe || topVibe));
                summary = sanitize(obj.summary || summary);
                setCache(aiCache, cacheKey, { archetype, topVibe, summary }, AI_TTL);
              }
            }
          } catch {}
        })()
      : Promise.resolve();

    // Run image downloads and AI generation concurrently
    const [avatarBuf, decoBuf, bannerBuf] = await Promise.all([
      fetchImage(avatarUrl),
      decoUrl ? fetchImage(decoUrl) : Promise.resolve(null),
      bannerUrl ? fetchImage(bannerUrl) : Promise.resolve(null),
      aiPromise,
    ]);

    if (isOwner) {
      archetype = OWNER_DEFAULT_TITLE;
    } else if (!titleObj && !validCachedAI) {
      if (isForbiddenTitle(archetype, usedSet)) {
        const freshFb = pickFunFallback(messagesCount, daysInServer, msgsPerDay, rank, usedSet, userId);
        archetype = freshFb.archetype;
        topVibe = freshFb.topVibe;
        summary = freshFb.summary;
      }
      recordUsedTitle(guildId, archetype);
    }

    const canvas = createCanvas(CW, CH);
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);

    await renderCanvas(ctx, {
      bannerBuf,
      avatarBuf,
      decoBuf,
      fetchedMember,
      fetchedUser,
      messagesCount,
      rank,
      percentile,
      daysInServer,
      msgsPerDay,
      joinedMonthYear,
      archetype,
      topVibe,
      summary,
      isOwner,
      titleObj:
        titleObj ||
        (isOwner
          ? { title: OWNER_DEFAULT_TITLE, color: OWNER_DEFAULT_COLOR }
          : { title: archetype, color: DEFAULT_COLOR }),
    });

    const buf = canvas.toBuffer('image/jpeg', 92);
    await message
      .reply({
        files: [new AttachmentBuilder(buf, { name: 'wrapped.jpg' })],
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => {});
  },
};