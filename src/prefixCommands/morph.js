const { isOwner } = require('../utils/checkPerms.js');
const { sendError, brandEmbed, COLORS } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const COOLDOWN_MS = 15_000;
const COLLECTOR_MS = 2 * 60 * 1000;
const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 520;
const BG_COLOR = '#13141A';

const CLASSIFY_TIMEOUT_MS = 10_000;
const MORPH_TIMEOUT_MS = 45_000;
const FETCH_TIMEOUT_MS = 10_000;

const userCooldowns = new Map();

const ASSET_ROOT = path.join(__dirname, '..', 'assets', 'morph');

const MORPH_PROMPT = `Blend the subject in the first image toward the facial bone structure, jawline, eye area, and hairstyle of the person in the second image. Keep the exact same pose, expression, outfit, skin tone, lighting, and background from the first image unchanged. Only morph the facial architecture and hair to match the second image's archetype so it looks like a realistic photo edit of the same picture.`;

const CLASSIFY_PROMPT = `Analyze this photo and return ONLY a JSON object with two fields:
{
  "gender": "male" | "female",
  "hair": "black" | "brown" | "blonde" | "red" | "other"
}
Base gender on apparent facial features. Base hair on the dominant visible hair color. If unclear, use "other" for hair.`;

function getImageFromMessage(message) {
  if (message.attachments.size > 0) {
    const attachment = message.attachments.first();
    if (attachment.contentType?.startsWith('image/')) return attachment.url;
  }
  for (const embed of message.embeds) {
    if (embed.image?.url) return embed.image.url;
    if (embed.thumbnail?.url) return embed.thumbnail.url;
  }
  return null;
}

function getAllReferenceImages(mode) {
  const dir = path.join(ASSET_ROOT, mode);
  if (!fs.existsSync(dir)) {
    console.warn(`[MORPH] Reference dir not found: ${dir}`);
    return [];
  }
  return fs.readdirSync(dir)
    .filter(f => !f.startsWith('.') && /\.(jpe?g|png|webp|avif)$/i.test(f))
    .map(f => path.join(dir, f));
}

function filterByHairColor(files, hairColor) {
  if (hairColor === 'other') return files;
  const normalized = hairColor.toLowerCase();
  const matched = files.filter(f => {
    const name = path.basename(f).toLowerCase();
    return name.includes(normalized);
  });
  return matched.length ? matched : files;
}

function pickRandomRefImage(files, excludePath = null) {
  if (!files.length) return null;
  const available = excludePath ? files.filter(f => f !== excludePath) : files;
  if (!available.length) return files[0];
  return available[Math.floor(Math.random() * available.length)];
}

function imageFileToBase64(filePath) {
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { base64: buffer.toString('base64'), mimeType };
}

async function fetchImageAsBase64(url) {
  const response = await axios.get(url, { responseType: 'arraybuffer', timeout: FETCH_TIMEOUT_MS });
  const mimeType = response.headers['content-type'] || 'image/png';
  const base64 = Buffer.from(response.data).toString('base64');
  return { base64, mimeType };
}

async function classifyWithGemini(apiKey, sourceBase64, sourceMimeType) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;
  const body = {
    contents: [{
      parts: [
        { text: CLASSIFY_PROMPT },
        { inline_data: { mime_type: sourceMimeType, data: sourceBase64 } }
      ]
    }],
    generationConfig: {
      responseMimeType: 'application/json'
    }
  };
  const response = await axios.post(url, body, { timeout: CLASSIFY_TIMEOUT_MS });
  const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('No classification response');
  const parsed = JSON.parse(text);
  return {
    gender: parsed.gender === 'female' ? 'female' : 'male',
    hair: ['black', 'brown', 'blonde', 'red', 'other'].includes(parsed.hair) ? parsed.hair : 'other'
  };
}

async function editWithGemini(apiKey, sourceBase64, sourceMimeType, refBase64, refMimeType, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;
  const body = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: sourceMimeType, data: sourceBase64 } },
        { inline_data: { mime_type: refMimeType, data: refBase64 } }
      ]
    }],
    generationConfig: {
      responseModalities: ['IMAGE']
    }
  };
  const response = await axios.post(url, body, { timeout: MORPH_TIMEOUT_MS });
  const candidate = response.data?.candidates?.[0];
  if (!candidate) throw new Error('No candidate returned from Gemini');
  const parts = candidate.content?.parts || [];
  for (const part of parts) {
    if (part.inline_data?.data) {
      return Buffer.from(part.inline_data.data, 'base64');
    }
  }
  throw new Error('No image data in Gemini response');
}

async function stitchSideBySide(originalBuffer, morphedBuffer) {
  const originalImg = await loadImage(originalBuffer);
  const morphedImg = await loadImage(morphedBuffer);

  const canvas = createCanvas(CANVAS_WIDTH, CANVAS_HEIGHT);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const halfWidth = CANVAS_WIDTH / 2;
  const imgHeight = CANVAS_HEIGHT - 60;

  function drawFitted(img, x, y, w, h) {
    const scale = Math.min(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  drawFitted(originalImg, 0, 0, halfWidth, imgHeight);
  drawFitted(morphedImg, halfWidth, 0, halfWidth, imgHeight);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('BEFORE', halfWidth / 2, imgHeight + 10);
  ctx.fillText('AFTER', halfWidth + halfWidth / 2, imgHeight + 10);

  return canvas.toBuffer('image/png');
}

function buildButtons(disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('morph_toggle')
      .setLabel('⇄ Before / After')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId('morph_reroll')
      .setLabel('↻ Reroll')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled)
  );
}

async function sendMorphResult(message, originalBuffer, morphedBuffer, showComparison = false) {
  const attachmentBuffer = showComparison
    ? await stitchSideBySide(originalBuffer, morphedBuffer)
    : morphedBuffer;
  const filename = showComparison ? 'comparison.png' : 'morph.png';
  const attachment = new AttachmentBuilder(attachmentBuffer, { name: filename });

  const embed = brandEmbed(new EmbedBuilder()
    .setColor(COLORS.blurple)
    .setDescription('✦ **Morphed**')
    .setImage(`attachment://${filename}`)
    .setFooter({ text: showComparison ? 'Click ⇄ to return to morphed view' : 'Click ⇄ for side-by-side comparison' }), message.client);

  return message.editReply({ embeds: [embed], files: [attachment], components: [buildButtons()] });
}

function formatError(err) {
  if (err?.response) {
    const status = err.response.status;
    const data = err.response.data;
    let reason = '';
    if (data?.error?.message) reason = data.error.message;
    else if (data?.message) reason = data.message;
    else if (typeof data === 'string') reason = data;
    else reason = JSON.stringify(data).slice(0, 200);
    return `${status} ${reason}`;
  }
  if (err?.code === 'ECONNABORTED' || err?.message?.includes('timeout')) return `Timed out after ${MORPH_TIMEOUT_MS / 1000}s`;
  return err?.message || 'Unknown error';
}

module.exports = {
  name: 'morph',
  aliases: [],
  description: 'AI face morph using reference images from assets/morph/chad|stacy with smart hair/gender matching',
  usage: "morph <chad|stacy|prompt> [@user|reply] — auto-detects gender/hair if no subcommand",
  permissions: 'Everyone',
  async execute(message, args, client) {
    if (args[0]?.toLowerCase() === 'morph') args.shift();

    const ownerBypass = isOwner(message.author.id);
    const now = Date.now();
    const lastUse = userCooldowns.get(message.author.id) || 0;
    if (!ownerBypass && now - lastUse < COOLDOWN_MS) {
      const remaining = Math.ceil((COOLDOWN_MS - (now - lastUse)) / 1000);
      return sendError(message, 'Cooldown', `Please wait ${remaining}s before using morph again.`);
    }
    userCooldowns.set(message.author.id, now);

    let sourceImageUrl = null;
    let mode = 'auto';
    let customPrompt = '';

    const firstArg = args[0]?.toLowerCase();
    if (firstArg === 'chad') {
      mode = 'chad';
      args.shift();
    } else if (firstArg === 'stacy') {
      mode = 'stacy';
      args.shift();
    }

    customPrompt = args.join(' ').trim();

    if (message.reference) {
      try {
        const refMsg = await message.fetchReference().catch(() => null);
        if (refMsg) sourceImageUrl = getImageFromMessage(refMsg);
      } catch {}
    }

    if (!sourceImageUrl && message.attachments.size > 0) {
      sourceImageUrl = getImageFromMessage(message);
    }

    if (!sourceImageUrl && args.length > 0 && !customPrompt) {
      const maybeMention = args[0];
      const member = await resolveMember(message.guild, maybeMention);
      if (member) {
        sourceImageUrl = member.user.displayAvatarURL({ extension: 'png', size: 1024 });
        args.shift();
        customPrompt = args.join(' ').trim();
      }
    }

    if (!sourceImageUrl) {
      return sendError(message, 'No Source Image', 'Reply to an image, attach one, or mention a user to use their avatar.');
    }

    const loadingEmbed = brandEmbed(new EmbedBuilder()
      .setColor(COLORS.blurple)
      .setDescription('✦ Analyzing image...'), client);
    const replyMsg = await message.reply({ embeds: [loadingEmbed], allowedMentions: { repliedUser: false } });

    try {
      const { base64: sourceBase64, mimeType: sourceMimeType } = await fetchImageAsBase64(sourceImageUrl);
      const sourceBuffer = Buffer.from(sourceBase64, 'base64');

      let detectedGender = 'male';
      let detectedHair = 'other';
      let pickMode;
      let prompt;

      if (customPrompt) {
        prompt = `${customPrompt}. ${MORPH_PROMPT}`;
        pickMode = mode === 'auto' ? 'chad' : mode;
      } else if (mode === 'auto') {
        if (process.env.GEMINI_API_KEY) {
          try {
            const classification = await classifyWithGemini(process.env.GEMINI_API_KEY, sourceBase64, sourceMimeType);
            detectedGender = classification.gender;
            detectedHair = classification.hair;
            pickMode = detectedGender === 'female' ? 'stacy' : 'chad';
          } catch (e) {
            console.warn('[MORPH] Classification failed, defaulting to male/chad:', e.message);
            pickMode = 'chad';
          }
        } else {
          pickMode = 'chad';
        }
        prompt = `Analyze the subject in the first image and detect their apparent gender. If male, blend toward the facial bone structure, jawline, eye area, and hairstyle of the Chad reference. If female, blend toward the Stacy reference. Keep the exact same pose, expression, outfit, skin tone, lighting, and background from the first image unchanged. Only morph the facial architecture and hair to match the appropriate archetype so it looks like a realistic photo edit of the same picture.`;
      } else {
        prompt = MORPH_PROMPT;
        pickMode = mode;
      }

      await replyMsg.edit({ embeds: [brandEmbed(new EmbedBuilder()
        .setColor(COLORS.blurple)
        .setDescription('✦ Morphing image...'), client)] });

      const allRefs = getAllReferenceImages(pickMode);
      const filteredRefs = filterByHairColor(allRefs, detectedHair);
      let refImagePath = pickRandomRefImage(filteredRefs);
      let refData = refImagePath ? imageFileToBase64(refImagePath) : null;
      let usedRefPath = refImagePath;

      if (!refData) {
        await replyMsg.edit({ embeds: [brandEmbed(new EmbedBuilder()
          .setColor(COLORS.red)
          .setDescription(`> ✗ **No Reference Images**\n> Add images to \`src/assets/morph/${pickMode}/\``), client)], components: [] });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        await replyMsg.edit({ embeds: [brandEmbed(new EmbedBuilder()
          .setColor(COLORS.red)
          .setDescription('> ✗ **Not Configured**\n> Add `GEMINI_API_KEY` to `.env`.'), client)], components: [] });
        return;
      }

      let morphedBuffer = await editWithGemini(
        process.env.GEMINI_API_KEY,
        sourceBase64, sourceMimeType,
        refData.base64, refData.mimeType,
        prompt
      );

      const resultMsg = await sendMorphResult(replyMsg, sourceBuffer, morphedBuffer, false);

      let showingComparison = false;
      let currentRefPath = usedRefPath;
      let currentPickMode = pickMode;
      let currentFilteredRefs = filteredRefs;
      let currentPrompt = prompt;

      const collector = resultMsg.createMessageComponentCollector({
        filter: i => i.user.id === message.author.id,
        time: COLLECTOR_MS
      });

      collector.on('collect', async (i) => {
        try {
          if (i.customId === 'morph_toggle') {
            showingComparison = !showingComparison;
            await sendMorphResult(i, sourceBuffer, morphedBuffer, showingComparison);
            await i.deferUpdate().catch(() => {});
          } else if (i.customId === 'morph_reroll') {
            await i.deferUpdate().catch(() => {});
            const loadingEmbed = brandEmbed(new EmbedBuilder()
              .setColor(COLORS.blurple)
              .setDescription('✦ Rerolling...'), client);
            await i.editReply({ embeds: [loadingEmbed], components: [] });

            let newRefPath = pickRandomRefImage(currentFilteredRefs, currentRefPath);
            const newRefData = newRefPath ? imageFileToBase64(newRefPath) : null;
            if (!newRefData) {
              await i.editReply({ embeds: [brandEmbed(new EmbedBuilder()
                .setColor(COLORS.red)
                .setDescription('> ✗ **No Reference Images**'), client)], components: [] });
              return;
            }

            let newMorphedBuffer = await editWithGemini(
              process.env.GEMINI_API_KEY,
              sourceBase64, sourceMimeType,
              newRefData.base64, newRefData.mimeType,
              currentPrompt
            );

            morphedBuffer = newMorphedBuffer;
            currentRefPath = newRefPath;
            showingComparison = false;
            await sendMorphResult(i, sourceBuffer, morphedBuffer, false);
          }
        } catch (err) {
          console.error('[MORPH INTERACTION ERROR]:', err?.response?.status, err?.response?.data || err?.message);
          await i.followUp({ content: 'Failed to process interaction.', ephemeral: true }).catch(() => {});
        }
      });

      collector.on('end', async () => {
        try {
          await resultMsg.edit({ components: [buildButtons(true)] }).catch(() => {});
        } catch {}
      });

    } catch (err) {
      const reason = formatError(err);
      console.error('[MORPH ERROR]:', err?.response?.status, err?.response?.data || err?.message);
      await replyMsg.edit({ embeds: [brandEmbed(new EmbedBuilder()
        .setColor(COLORS.red)
        .setDescription(`> ✗ **Morph Failed**\n> ${reason}`), client)], components: [] }).catch(() => {});
    }
  }
};