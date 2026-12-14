const fs = require('fs');
const path = require('path');
const axios = require('axios');
const sharp = require('sharp');
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
} = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { isOwner } = require('../utils/owner.js');

const INDEX_PATH = path.resolve(__dirname, '..', '..', 'data', 'media_index.json');
const MAX_ITEMS_PER_GUILD = 1500;
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

let indexCache = null;

function loadIndex() {
  if (indexCache) return indexCache;
  try {
    if (fs.existsSync(INDEX_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
      indexCache = parsed && typeof parsed === 'object' ? parsed : {};
      return indexCache;
    }
  } catch {}
  indexCache = {};
  return indexCache;
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(INDEX_PATH), { recursive: true });
      fs.writeFileSync(INDEX_PATH, JSON.stringify(loadIndex(), null, 2), 'utf8');
    } catch (err) {
      console.warn('[FINDMEDIA] Save failed:', err.message);
    }
  }, 1500);
}

function getGuildItems(guildId) {
  const db = loadIndex();
  if (!Array.isArray(db[guildId])) db[guildId] = [];
  return db[guildId];
}

function isMediaUrl(url, contentType = '') {
  if (!url) return false;
  if (contentType && (contentType.startsWith('image/') || contentType === 'image/gif')) return true;
  const clean = String(url).split('?')[0].toLowerCase();
  return /\.(png|jpe?g|gif|webp|bmp)$/.test(clean);
}

function extractMediaFromMessage(msg) {
  const found = [];
  if (!msg) return found;

  for (const att of msg.attachments?.values?.() || []) {
    if (isMediaUrl(att.url, att.contentType || '')) {
      found.push({
        url: att.proxyURL || att.url,
        rawUrl: att.url,
        kind: (att.contentType === 'image/gif' || /\.gif(\?|$)/i.test(att.url)) ? 'gif' : 'image',
      });
    }
  }

  for (const emb of msg.embeds || []) {
    const embUrl = emb.image?.url || emb.thumbnail?.url;
    if (embUrl && (emb.type === 'gifv' || emb.type === 'image' || isMediaUrl(embUrl))) {
      found.push({
        url: embUrl,
        rawUrl: embUrl,
        kind: emb.type === 'gifv' || /\.gif(\?|$)/i.test(embUrl) ? 'gif' : 'image',
      });
    }
  }

  const sticker = msg.stickers?.first?.();
  if (sticker?.url && isMediaUrl(sticker.url)) {
    found.push({ url: sticker.url, rawUrl: sticker.url, kind: 'sticker' });
  }

  return found;
}

async function fetchBuffer(url, timeout = 3500) {
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout,
      maxContentLength: 10 * 1024 * 1024,
    });
    return Buffer.from(res.data);
  } catch {
    return null;
  }
}

// 64-bit Difference Hash (dHash) using 9x8 grayscale via sharp
async function computeDHash(buf) {
  try {
    const { data } = await sharp(buf, { animated: false })
      .resize(9, 8, { fit: 'fill' })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const left = data[y * 9 + x];
        const right = data[y * 9 + x + 1];
        bits += left > right ? '1' : '0';
      }
    }
    return BigInt('0b' + bits).toString(16).padStart(16, '0');
  } catch {
    return null;
  }
}

function hammingDistance(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== 16 || hexB.length !== 16) return 64;
  try {
    let x = BigInt('0x' + hexA) ^ BigInt('0x' + hexB);
    let dist = 0;
    while (x > 0n) {
      dist += Number(x & 1n);
      x >>= 1n;
    }
    return dist;
  } catch {
    return 64;
  }
}

async function toSmallJpegBase64(buf) {
  try {
    const out = await sharp(buf, { animated: false })
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return out.toString('base64');
  } catch {
    return null;
  }
}

async function describeImageWithAI(buf, extraPrompt = '') {
  if (!process.env.GEMINI_API_KEY) return null;
  const b64 = await toSmallJpegBase64(buf);
  if (!b64) return null;

  const prompt =
    extraPrompt ||
    'Describe this image or GIF frame concisely for visual search. Return strict JSON only: {"tags":["6 to 10 lowercase keywords: subject, action, meme format, colors, mood, text"],"caption":"short 8-14 word description"}';

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: 'image/jpeg', data: b64 } },
                ],
              },
            ],
            generationConfig: { maxOutputTokens: 160, temperature: 0.2 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const mt = text.match(/\{[\s\S]*\}/);
      if (mt) return JSON.parse(mt[0]);
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

async function indexMessageMedia(msg, withAI = true) {
  if (!msg?.guild || msg.author?.bot) return 0;
  const mediaList = extractMediaFromMessage(msg);
  if (!mediaList.length) return 0;

  const items = getGuildItems(msg.guild.id);
  let added = 0;

  for (let i = 0; i < mediaList.length; i++) {
    const m = mediaList[i];
    const id = `${msg.id}_${i}`;
    if (items.some((x) => x.id === id)) continue;

    const buf = await fetchBuffer(m.url);
    if (!buf) continue;

    const dhash = await computeDHash(buf);
    let tags = [];
    let caption = msg.content ? msg.content.slice(0, 120) : '';

    if (withAI && process.env.GEMINI_API_KEY) {
      const ai = await describeImageWithAI(buf);
      if (ai) {
        if (Array.isArray(ai.tags)) tags = ai.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean);
        if (ai.caption) caption = String(ai.caption).trim();
      }
    }

    items.unshift({
      id,
      messageId: msg.id,
      channelId: msg.channel.id,
      authorId: msg.author?.id || null,
      authorTag: msg.author?.username || 'Unknown',
      jumpUrl: msg.url,
      url: m.url,
      kind: m.kind,
      dhash,
      tags,
      caption,
      ts: msg.createdTimestamp || Date.now(),
    });
    added++;
  }

  if (items.length > MAX_ITEMS_PER_GUILD) {
    items.length = MAX_ITEMS_PER_GUILD;
  }
  if (added > 0) scheduleSave();
  return added;
}

function attachAutoIndexer(client) {
  if (!client || client._findmediaHooked) return;
  client._findmediaHooked = true;
  client.on('messageCreate', (msg) => {
    if (!msg.guild || msg.author?.bot) return;
    if (msg.attachments?.size || msg.embeds?.length || msg.stickers?.size) {
      indexMessageMedia(msg, true).catch(() => {});
    }
  });
}

function tokenOverlapScore(queryTags, queryCaption, item) {
  const qWords = new Set(
    [
      ...(queryTags || []),
      ...String(queryCaption || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/),
    ].filter((w) => w.length > 2)
  );
  if (!qWords.size) return 0;

  const iWords = new Set(
    [
      ...(item.tags || []),
      ...String(item.caption || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/),
    ].filter((w) => w.length > 2)
  );
  if (!iWords.size) return 0;

  let hits = 0;
  for (const w of qWords) {
    if (iWords.has(w)) hits++;
  }
  return hits / Math.max(1, Math.min(qWords.size, 8));
}

async function rerankWithAI(queryDesc, candidates) {
  if (!process.env.GEMINI_API_KEY || candidates.length <= 1) return candidates;
  const listText = candidates
    .map((c, idx) => `${idx}: [${c.kind}] ${c.caption || 'no caption'} | tags: ${(c.tags || []).join(', ')}`)
    .join('\n');

  const prompt = `Query image: "${queryDesc.caption || ''}" | tags: ${(queryDesc.tags || []).join(', ')}
Rank the most visually or semantically similar candidates below (0 to ${candidates.length - 1}).
Candidates:
${listText}
Return strict JSON only: {"ranked":[{"index":0,"score":0-100}]}`;

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 200, temperature: 0.1 },
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const mt = text.match(/\{[\s\S]*\}/);
      if (mt) {
        const parsed = JSON.parse(mt[0]);
        if (Array.isArray(parsed.ranked)) {
          const scoreMap = new Map();
          for (const r of parsed.ranked) {
            if (typeof r.index === 'number' && typeof r.score === 'number') {
              scoreMap.set(r.index, Math.max(0, Math.min(100, r.score)));
            }
          }
          return candidates
            .map((c, idx) => ({
              ...c,
              finalScore: Math.max(c.hashScore, scoreMap.get(idx) ?? c.textScore),
            }))
            .sort((a, b) => b.finalScore - a.finalScore);
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return candidates;
}

module.exports = {
  name: 'findmedia',
  aliases: ['fm', 'findimg', 'findgif', 'mediasearch'],
  description: 'Find matching or similar images/GIFs posted in the server',
  usage: 'findmedia <attach image/gif or reply> | findmedia scan [#channel|all] [limit] | findmedia stats',
  async execute(message, args, client) {
    if (!message.guild) return;
    attachAutoIndexer(client);

    const cleanArgs = [...args];
    const invoked = (message.content.slice(1).trim().split(/\s+/)[0] || '').toLowerCase();
    if (cleanArgs[0] && cleanArgs[0].toLowerCase() === invoked) cleanArgs.shift();

    const sub = cleanArgs[0]?.toLowerCase();
    const guildId = message.guild.id;

    // 1. Stats
    if (sub === 'stats') {
      const items = getGuildItems(guildId);
      const aiCount = items.filter((i) => i.tags?.length).length;
      const embed = brandEmbed(
        new EmbedBuilder()
          .setColor(0x5865f2)
          .setDescription(`> **Media Index Stats**\n> Indexed items: **${items.length}**\n> AI-tagged items: **${aiCount}**\n> Auto-indexing: **Active**`),
        client
      );
      return message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    // 2. Scan / Backfill
    if (sub === 'scan' || sub === 'index') {
      const canScan = hasPermission(message, 'ManageMessages') || isOwner(message.author.id);
      if (!canScan) {
        return message.reply('You need **Manage Messages** permission to run a media scan.').catch(() => {});
      }

      const targetArg = cleanArgs[1];
      const limitArg = parseInt(cleanArgs[2] || cleanArgs[1], 10);
      const perChannelLimit = Number.isFinite(limitArg) ? Math.min(Math.max(limitArg, 20), 400) : 150;

      const scanAll = targetArg?.toLowerCase() === 'all';
      let channels = [message.channel];
      if (scanAll) {
        channels = [...message.guild.channels.cache.values()].filter(
          (c) =>
            (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement) &&
            c.permissionsFor(message.guild.members.me)?.has(['ViewChannel', 'ReadMessageHistory'])
        );
      } else if (message.mentions.channels.first()) {
        channels = [message.mentions.channels.first()];
      }

      const statusMsg = await message
        .reply({
          embeds: [
            brandEmbed(
              new EmbedBuilder()
                .setColor(0x5865f2)
                .setDescription(`> ◷ Scanning **${channels.length}** channel${channels.length > 1 ? 's' : ''} (up to ${perChannelLimit} msgs each)...`),
              client
            ),
          ],
          allowedMentions: { repliedUser: false },
        })
        .catch(() => null);

      let scannedMsgs = 0;
      let indexedCount = 0;

      for (const ch of channels.slice(0, 20)) {
        let before;
        let fetchedInCh = 0;
        const cap = scanAll ? Math.min(perChannelLimit, 100) : perChannelLimit;
        while (fetchedInCh < cap) {
          const batchSize = Math.min(100, cap - fetchedInCh);
          const batch = await ch.messages.fetch({ limit: batchSize, before }).catch(() => null);
          if (!batch || batch.size === 0) break;
          fetchedInCh += batch.size;
          scannedMsgs += batch.size;
          before = batch.last().id;

          for (const m of batch.values()) {
            const added = await indexMessageMedia(m, indexedCount < 40);
            indexedCount += added;
          }
        }
      }

      const doneEmbed = brandEmbed(
        new EmbedBuilder()
          .setColor(0x57f287)
          .setDescription(`> ✓ Scanned **${scannedMsgs}** messages and indexed **${indexedCount}** media items.\n> Total indexed in server: **${getGuildItems(guildId).length}**`),
        client
      );
      if (statusMsg) return statusMsg.edit({ embeds: [doneEmbed] }).catch(() => {});
      return message.reply({ embeds: [doneEmbed], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    // 3. Search Mode — get query image from attachment, reply, or URL arg
    let queryMedia = extractMediaFromMessage(message)[0] || null;
    if (!queryMedia && message.reference?.messageId) {
      const ref = await message.fetchReference().catch(() => null);
      if (ref) queryMedia = extractMediaFromMessage(ref)[0] || null;
    }
    if (!queryMedia && cleanArgs[0] && /^https?:\/\//i.test(cleanArgs[0])) {
      queryMedia = { url: cleanArgs[0], rawUrl: cleanArgs[0], kind: 'image' };
    }

    if (!queryMedia) {
      return message
        .reply({
          embeds: [
            brandEmbed(
              new EmbedBuilder()
                .setColor(0x2b2d31)
                .setDescription('> Attach an **image/GIF**, reply to one, or pass a URL.\n> Run `\'findmedia scan` first to index older channel messages.'),
              client
            ),
          ],
          allowedMentions: { repliedUser: false },
        })
        .catch(() => {});
    }

    const items = getGuildItems(guildId);
    if (items.length === 0) {
      return message
        .reply('No media is indexed yet. Run `\'findmedia scan` in a channel first (and new posts will auto-index).')
        .catch(() => {});
    }

    await message.channel.sendTyping().catch(() => {});

    const queryBuf = await fetchBuffer(queryMedia.url, 5000);
    if (!queryBuf) {
      return message.reply('Could not download the attached image/GIF.').catch(() => {});
    }

    const queryHash = await computeDHash(queryBuf);
    const queryDesc = (await describeImageWithAI(queryBuf)) || { tags: [], caption: '' };

    // Score all indexed items
    let scored = items.map((item) => {
      const dist = queryHash && item.dhash ? hammingDistance(queryHash, item.dhash) : 64;
      const hashScore = Math.max(0, Math.round(((64 - dist) / 64) * 100));
      const overlap = tokenOverlapScore(queryDesc.tags, queryDesc.caption, item);
      const textScore = Math.round(overlap * 85);
      return {
        ...item,
        dist,
        hashScore,
        textScore,
        finalScore: Math.max(hashScore >= 82 ? hashScore : 0, textScore, Math.round(hashScore * 0.5 + textScore * 0.5)),
      };
    });

    // If top hash match is NOT near-exact, let AI rerank top 12 semantic candidates
    scored.sort((a, b) => b.finalScore - a.finalScore);
    const topExact = scored[0]?.dist <= 10;
    if (!topExact && process.env.GEMINI_API_KEY) {
      const topPool = scored.slice(0, 12);
      // Lazily tag any untagged items in the top pool
      for (const cand of topPool) {
        if (!cand.tags?.length) {
          const buf = await fetchBuffer(cand.url, 2500);
          if (buf) {
            const ai = await describeImageWithAI(buf);
            if (ai) {
              cand.tags = Array.isArray(ai.tags) ? ai.tags : [];
              cand.caption = ai.caption || cand.caption;
              scheduleSave();
            }
          }
        }
      }
      const reranked = await rerankWithAI(queryDesc, topPool);
      scored = [...reranked, ...scored.slice(12)];
    }

    const results = scored.filter((r) => r.finalScore >= 35).slice(0, 5);
    if (!results.length) {
      return message
        .reply({
          embeds: [
            brandEmbed(
              new EmbedBuilder()
                .setColor(0x2b2d31)
                .setDescription(`> No close match found across **${items.length}** indexed items.\n> Try running \`'findmedia scan\` in more channels.`),
              client
            ),
          ],
          allowedMentions: { repliedUser: false },
        })
        .catch(() => {});
    }

    let idx = 0;
    const render = (i, disabled = false) => {
      const r = results[i];
      const matchLabel = r.dist <= 10 ? 'Exact / Near Match' : 'Similar Match';
      const embed = brandEmbed(
        new EmbedBuilder()
          .setColor(r.dist <= 10 ? 0x57f287 : 0x5865f2)
          .setTitle(`${matchLabel} (${r.finalScore}%)`)
          .setDescription(
            `> **Posted by:** <@${r.authorId || '0'}> in <#${r.channelId}>\n` +
            `> **When:** <t:${Math.floor((r.ts || Date.now()) / 1000)}:R>\n` +
            `> **Link:** [Jump to Message](${r.jumpUrl})` +
            (r.caption ? `\n> **Vibe:** *${r.caption}*` : '')
          )
          .setImage(r.url)
          .setFooter({ text: `Match ${i + 1} of ${results.length} • ${items.length} indexed` }),
        client
      );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('fm_prev').setLabel('◀').setStyle(ButtonStyle.Secondary).setDisabled(disabled || i <= 0),
        new ButtonBuilder().setCustomId('fm_next').setLabel('▶').setStyle(ButtonStyle.Secondary).setDisabled(disabled || i >= results.length - 1)
      );

      return {
        embeds: [embed],
        components: results.length > 1 ? [row] : [],
        allowedMentions: { parse: [], repliedUser: false },
      };
    };

    const reply = await message.reply(render(0)).catch(() => null);
    if (!reply || results.length <= 1) return;

    const collector = reply.createMessageComponentCollector({
      filter: (i) => i.user.id === message.author.id,
      time: 60000,
    });

    collector.on('collect', async (i) => {
      if (i.customId === 'fm_prev' && idx > 0) idx--;
      if (i.customId === 'fm_next' && idx < results.length - 1) idx++;
      await i.update(render(idx)).catch(() => {});
    });

    collector.on('end', () => {
      reply.edit(render(idx, true)).catch(() => {});
    });
  },
};