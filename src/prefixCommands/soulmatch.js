const fs = require('fs');
const path = require('path');
const { resolveMember } = require('../utils/resolve.js');
const { getUserGender, getUserAgeGroup } = require('./genderrole.js');
const { AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const axios = require('axios');
const sharp = require('sharp');

const W = 840;
const H = 472;
const SCALE = 2;
const CW = W * SCALE;
const CH = H * SCALE;

const IMAGE_TTL = 5 * 60 * 1000;
const imageCache = new Map();
const inFlightImages = new Map();
const templateCache = new Map();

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

async function fetchBuffer(url, timeout = 3500) {
  if (!url) return null;
  const cached = getCache(imageCache, url);
  if (cached) return cached;
  if (inFlightImages.has(url)) return inFlightImages.get(url);

  const job = (async () => {
    try {
      const res = await axios.get(url, { responseType: 'arraybuffer', timeout });
      const buf = Buffer.from(res.data);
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

async function getSoulmateTemplate() {
  if (templateCache.has('soulmate')) return templateCache.get('soulmate');
  const baseDir = path.resolve(__dirname, '..', '..', 'assets');
  const candidates = [
    'soulmate_template.jpg',
    'soulmate_template.png',
    'soulmate_template.jpeg',
    'soulmate_template.webp',
    'soulmatch_template.jpg',
    'soulmatch_template.png',
    'soulmatch_template.jpeg',
    'soulmatch_template.webp',
  ];
  for (const filename of candidates) {
    const filePath = path.join(baseDir, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const buf = await sharp(filePath).resize(CW, CH, { fit: 'fill' }).png().toBuffer();
      const img = await loadImage(buf);
      templateCache.set('soulmate', img);
      return img;
    } catch {}
  }
  return null;
}

// Color-harmonize both PFPs slightly so mismatched avatars feel cohesive inside the twin dragon frames
async function loadHarmonizedAvatar(url) {
  const buf = await fetchBuffer(url);
  if (!buf) return null;
  try {
    const out = await sharp(buf)
      .resize(360, 360, { fit: 'cover', kernel: 'lanczos3' })
      .modulate({ brightness: 0.98, saturation: 1.06 })
      .png()
      .toBuffer();
    return await loadImage(out);
  } catch {
    try {
      return await loadImage(buf);
    } catch {
      return null;
    }
  }
}

function sanitizeDisplayName(member) {
  const raw = member?.displayName || member?.user?.globalName || member?.user?.username || 'user';
  const cleaned = String(raw)
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/g, '')
    .replace(/[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g, '')
    .replace(/[\uE000-\uF8FF]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || member?.user?.username || 'user';
}

function fitText(ctx, text, maxWidth, maxSize = 19, minSize = 12, weight = 'bold') {
  for (let size = maxSize; size >= minSize; size--) {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    if (ctx.measureText(text).width <= maxWidth) return { size, text };
  }
  let clipped = text;
  while (clipped.length > 1) {
    clipped = clipped.slice(0, -1);
    ctx.font = `${weight} ${minSize}px ${FONT_STACK}`;
    if (ctx.measureText(clipped + '...').width <= maxWidth) return { size: minSize, text: clipped + '...' };
  }
  return { size: minSize, text: '...' };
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

async function renderCanvas(member1, member2, gender1, gender2) {
  const canvas = createCanvas(CW, CH);
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);

  // Put Male on the Left (Blue Dragon) and Female on the Right (Purple Dragon)
  let leftMember = member1;
  let rightMember = member2;
  if (gender1 === 'female' && gender2 === 'male') {
    leftMember = member2;
    rightMember = member1;
  }

  const avUrlL = leftMember.displayAvatarURL({ extension: 'png', size: 512 });
  const avUrlR = rightMember.displayAvatarURL({ extension: 'png', size: 512 });
  const decoUrlL = leftMember.user?.avatarDecorationURL?.({ extension: 'png', size: 256 }) || null;
  const decoUrlR = rightMember.user?.avatarDecorationURL?.({ extension: 'png', size: 256 }) || null;

  const [templateImg, avL, avR, decoBufL, decoBufR] = await Promise.all([
    getSoulmateTemplate(),
    loadHarmonizedAvatar(avUrlL),
    loadHarmonizedAvatar(avUrlR),
    decoUrlL ? fetchBuffer(decoUrlL, 2500) : Promise.resolve(null),
    decoUrlR ? fetchBuffer(decoUrlR, 2500) : Promise.resolve(null),
  ]);

  const decoL = decoBufL ? await loadImage(decoBufL).catch(() => null) : null;
  const decoR = decoBufR ? await loadImage(decoBufR).catch(() => null) : null;

  ctx.save();
  roundRect(ctx, 0, 0, W, H, 20);
  ctx.clip();

  // 1. Dark base
  ctx.fillStyle = '#0B0612';
  ctx.fillRect(0, 0, W, H);

  // 2. Avatars fitted cleanly edge-to-edge inside the Blue Dragon (left) & Purple Dragon (right) frames
  const drawCircleAvatar = (img, deco, cx, cy, rx, ry) => {
    const rMax = Math.max(rx, ry);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - rMax, cy - rMax, rMax * 2, rMax * 2);
      ctx.restore();
    }
    if (deco) {
      const ds = ry * 2 * 1.18;
      ctx.drawImage(deco, cx - ds / 2, cy - ds / 2, ds, ds);
    }
  };

  const LEFT_CX = 191;
  const LEFT_CY = 210;
  const RIGHT_CX = 647;
  const RIGHT_CY = 211.5;
  const FRAME_RX = 98;
  const FRAME_RY = 92;

  drawCircleAvatar(avL, decoL, LEFT_CX, LEFT_CY, FRAME_RX, FRAME_RY);
  drawCircleAvatar(avR, decoR, RIGHT_CX, RIGHT_CY, FRAME_RX, FRAME_RY);

  // 3. Overlay the Twin-Dragon Soulmate Template using 'screen' so sakura/dragons wrap over edges
  if (templateImg) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(templateImg, 0, 0, W, H);
    ctx.restore();
  } else {
    // Clean fallback rings if template image is not found
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(LEFT_CX, LEFT_CY, FRAME_RX, FRAME_RY, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#E879F9';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(RIGHT_CX, RIGHT_CY, FRAME_RX, FRAME_RY, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 4. Display Name & @username inside the Left & Right Nameplate Boxes
  const drawNameplate = (member, cx, cy, accentColor) => {
    const dn = sanitizeDisplayName(member);
    const { size, text } = fitText(ctx, dn, 192, 19, 12, 'bold');

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 6;

    ctx.font = `bold ${size}px ${FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, cx, cy - 10);

    const handle = `@${member.user.username}`;
    const { size: hSize, text: hText } = fitText(ctx, handle, 192, 13, 10, 'normal');
    ctx.font = `${hSize}px ${FONT_STACK}`;
    ctx.fillStyle = accentColor;
    ctx.fillText(hText, cx, cy + 12);
    ctx.restore();
  };

  drawNameplate(leftMember, 204, 334.5, '#BAE6FD');
  drawNameplate(rightMember, 635.5, 335.5, '#F5D0FE');

  ctx.restore();
  return canvas;
}

async function findRandomMatch(guild, author, excludeId = null) {
  const authorGender = getUserGender(author);
  const authorAge = getUserAgeGroup(author);

  if (authorGender !== 'male' && authorGender !== 'female') {
    return { error: 'You need a **Male** or **Female** role to find a soulmate match.' };
  }
  if (!authorAge) {
    return { error: 'You need an age role (**13-14**, **15-17**, or **18+**) to find a soulmate match.' };
  }

  const targetGender = authorGender === 'male' ? 'female' : 'male';

  const filterPool = () =>
    [...guild.members.cache.values()].filter(
      (m) =>
        m &&
        !m.user?.bot &&
        m.id !== author.id &&
        getUserGender(m) === targetGender &&
        getUserAgeGroup(m) === authorAge
    );

  let pool = filterPool();
  if (pool.length < 3) {
    try {
      await guild.members.fetch();
      pool = filterPool();
    } catch {}
  }

  if (pool.length === 0) {
    return { error: `No **${authorAge}** **${targetGender}** members found to match with right now.` };
  }

  const filtered = excludeId && pool.length > 1 ? pool.filter((m) => m.id !== excludeId) : pool;
  const pick = filtered[Math.floor(Math.random() * filtered.length)];
  return { member: pick };
}

module.exports = {
  name: 'soulmatch',
  aliases: ['soulmate', 'sm'],
  description: 'Find your random soulmate match (same age role, opposite gender role)',
  usage: 'soulmate [@user1] [@user2]',
  async execute(message, args, client) {
    if (!message.guild) return;

    const a = [...args];
    if (a[0] && ['soulmatch', 'soulmate', 'sm'].includes(a[0].toLowerCase())) a.shift();

    const author = message.member;
    let member1;
    let member2;
    let isRandomMatch = false;
    let statusMsg = null;
    const sendLoadingEmbed = (text) => {
      const embed = brandEmbed(
        new EmbedBuilder()
          .setColor(0xe06ca8)
          .setDescription(text),
        client
      );
      return message.reply({
        embeds: [embed],
        allowedMentions: { parse: [], repliedUser: false },
      }).catch(() => null);
    };

    if (a.length === 0) {
      isRandomMatch = true;
      member1 = author;
      statusMsg = await sendLoadingEmbed('♡ **Finding your soulmate...**');

      const res = await findRandomMatch(message.guild, author);
      if (res.error) {
        if (statusMsg) return statusMsg.edit({ content: res.error, embeds: [] }).catch(() => {});
        return message.reply(res.error).catch(() => {});
      }
      member2 = res.member;
    } else if (a.length === 1) {
      member1 = author;
      member2 = await resolveMember(message.guild, a[0]);
      if (!member2) return message.reply('Could not find that user.').catch(() => {});
      if (member2.id === author.id) return message.reply("You can't match with yourself.").catch(() => {});
      statusMsg = await sendLoadingEmbed('♡ **Pairing your soulmates...**');
    } else {
      member1 = await resolveMember(message.guild, a[0]);
      member2 = await resolveMember(message.guild, a[1]);
      if (!member1 || !member2) return message.reply('Could not find one or both users.').catch(() => {});
      if (member1.id === member2.id) return message.reply("Can't match a user with themselves.").catch(() => {});
      statusMsg = await sendLoadingEmbed('♡ **Pairing your soulmates...**');
    }

    const gender1 = getUserGender(member1);
    const gender2 = getUserGender(member2);

    try {
      const canvas = await renderCanvas(member1, member2, gender1, gender2);
      const buffer = canvas.toBuffer('image/jpeg', 92);
      const attachment = new AttachmentBuilder(buffer, { name: 'soulmate.jpg' });

      const payload = {
        files: [attachment],
        allowedMentions: { parse: [], repliedUser: false },
      };

      if (isRandomMatch) {
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('soulmatch_rematch')
            .setLabel('✦ New Match')
            .setStyle(ButtonStyle.Secondary)
        );
        payload.components = [row];
      }

      let reply = null;
      if (statusMsg && message.channel.lastMessageId === statusMsg.id) {
        reply = await statusMsg.edit({ content: '', embeds: [], ...payload }).catch(() => null);
      } else {
        if (statusMsg) await statusMsg.delete().catch(() => {});
        reply = await message.reply(payload).catch(() => null);
      }

      if (isRandomMatch && reply) {
        const collector = reply.createMessageComponentCollector({
          filter: (i) => i.customId === 'soulmatch_rematch' && i.user.id === message.author.id,
          time: 60000,
        });

        collector.on('collect', async (i) => {
          await i.deferUpdate().catch(() => {});
          const res = await findRandomMatch(message.guild, author, member2?.id);
          if (res.error || !res.member) return;

          member2 = res.member;
          const newGender2 = getUserGender(member2);

          try {
            const newCanvas = await renderCanvas(member1, member2, gender1, newGender2);
            const newBuffer = newCanvas.toBuffer('image/jpeg', 92);
            const newAttachment = new AttachmentBuilder(newBuffer, { name: 'soulmate.jpg' });
            await i.editReply({ files: [newAttachment] }).catch(() => {});
          } catch (e) {
            console.error('Rematch canvas error:', e);
          }
        });

        collector.on('end', () => {
          const disabledRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId('soulmatch_rematch')
              .setLabel('✦ New Match')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(true)
          );
          reply.edit({ components: [disabledRow] }).catch(() => {});
        });
      }
    } catch (error) {
      console.error('Soulmatch canvas error:', error);
      if (statusMsg) return statusMsg.edit({ content: 'Failed to generate soulmate image.', embeds: [] }).catch(() => {});
      return message.reply('Failed to generate soulmate image.').catch(() => {});
    }
  },
};