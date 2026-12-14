const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
} = require('discord.js');
const axios = require('axios');
const { readJSON } = require('../utils/storage.js');
const { isOwner } = require('../utils/owner.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction } = require('../utils/ui.js');

const messageSnipes = new Map();
const editSnipes = new Map();
const reactionSnipes = new Map();

const suppressedMessageIds = new Set();
const suppressExpiry = new Map();

const MAX_SNIPES = 10;
const SUPPRESS_TTL_MS = 5 * 60 * 1000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const DARK_GRAY = 0x2b2d31;

function suppressSnipes(ids) {
  if (!ids) return;
  const now = Date.now();
  for (const id of ids) {
    if (id === undefined || id === null) continue;
    const key = String(id);
    suppressedMessageIds.add(key);
    suppressExpiry.set(key, now + SUPPRESS_TTL_MS);
  }
}

function isSnipeSuppressed(id) {
  if (id === undefined || id === null) return false;
  const key = String(id);
  if (!suppressedMessageIds.has(key)) return false;
  suppressedMessageIds.delete(key);
  suppressExpiry.delete(key);
  return true;
}

function removeSnipesByIds(channelId, ids) {
  if (!ids || ids.length === 0) return;
  const list = messageSnipes.get(channelId);
  if (!list || list.length === 0) return;
  const idSet = new Set(ids.map(String));
  const remaining = list.filter((s) => !idSet.has(String(s.messageId || s.id)));
  if (remaining.length === list.length) return;
  if (remaining.length === 0) messageSnipes.delete(channelId);
  else messageSnipes.set(channelId, remaining);
}

setInterval(() => {
  const now = Date.now();
  for (const [id, expiry] of suppressExpiry.entries()) {
    if (now >= expiry) {
      suppressedMessageIds.delete(id);
      suppressExpiry.delete(id);
    }
  }
}, 60 * 1000).unref();

function pushSnipe(map, channelId, data) {
  if (data?.author?.bot || data?.user?.bot) return;
  if (!map.has(channelId)) {
    map.set(channelId, []);
  }
  const snipes = map.get(channelId);
  snipes.unshift({ ...data, timestamp: Date.now() });
  if (snipes.length > MAX_SNIPES) {
    snipes.pop();
  }
}

function isImageAttachment(att) {
  if (!att) return false;
  if (att.contentType && att.contentType.startsWith('image/')) return true;
  const target = (att.name || att.url || '').split('?')[0].toLowerCase();
  return /\.(png|jpe?g|gif|webp|bmp)$/.test(target);
}

async function fetchImageBuffer(url) {
  if (!url) return null;
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 3000,
      maxContentLength: MAX_IMAGE_BYTES,
    });
    const buf = Buffer.from(res.data);
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
    return buf;
  } catch {
    return null;
  }
}

async function recordDeletedMessage(message) {
  if (!message || message.partial || !message.guild) return;
  if (message.author?.bot) return;

  const rawAttachments = [...(message.attachments?.values?.() || [])];
  const imageAtts = rawAttachments.filter(isImageAttachment);
  const otherAtts = rawAttachments.filter((a) => !isImageAttachment(a));

  const images = [];
  for (let i = 0; i < imageAtts.length; i++) {
    const att = imageAtts[i];
    const url = att.proxyURL || att.url;
    const extMatch = (att.name || url || '').split('?')[0].match(/\.(png|jpe?g|gif|webp|bmp)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const name = `snipe_${message.id}_${i}.${ext}`;
    const buffer = await fetchImageBuffer(url);
    images.push({ name, buffer, url });
  }

  // Fallback to sticker or embed image if no image attachments
  if (images.length === 0) {
    const sticker = message.stickers?.first?.();
    if (sticker?.url) {
      const buffer = await fetchImageBuffer(sticker.url);
      images.push({ name: `sticker_${message.id}.png`, buffer, url: sticker.url });
    } else {
      const embedImg = message.embeds?.[0]?.image?.url || message.embeds?.[0]?.thumbnail?.url;
      if (embedImg) {
        const buffer = await fetchImageBuffer(embedImg);
        images.push({ name: `embed_${message.id}.png`, buffer, url: embedImg });
      }
    }
  }

  pushSnipe(messageSnipes, message.channel.id, {
    author: message.author,
    content: message.content,
    attachments: rawAttachments.map((a) => a.proxyURL || a.url),
    otherAttachments: otherAtts.map((a) => `[${a.name || 'attachment'}](${a.url})`),
    images,
    embeds: message.embeds,
    channelId: message.channel.id,
    guildId: message.guild.id,
    id: message.id,
    messageId: message.id,
  });
}

function formatTimeAgo(ts) {
  const diffSec = Math.max(0, Math.floor((Date.now() - (ts || Date.now())) / 1000));
  if (diffSec < 60) return `${diffSec} second${diffSec === 1 ? '' : 's'} ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? '' : 's'} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}

function buildButtons(index, total, disabledAll = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('snipe_prev')
      .setLabel('◀')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabledAll || index <= 0),
    new ButtonBuilder()
      .setCustomId('snipe_next')
      .setLabel('▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabledAll || index >= total - 1),
    new ButtonBuilder()
      .setCustomId('snipe_jump')
      .setLabel('⇅')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabledAll || total <= 1),
    new ButtonBuilder()
      .setCustomId('snipe_close')
      .setLabel('✖')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabledAll)
  );
}

async function runSnipePaginator(message, snipes, startIndex, formatItem, emptyText) {
  if (!snipes || snipes.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setDescription(`> ${emptyText}`)
      .setColor(DARK_GRAY);
    return message
      .reply({ embeds: [emptyEmbed], allowedMentions: { parse: [], repliedUser: false } })
      .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
      .catch(() => {});
  }

  let index = Math.max(0, Math.min(startIndex, snipes.length - 1));

  const render = (idx, disabledAll = false) => {
    const item = snipes[idx];
    const { authorName, body, image, imageAttachment, actionWord, noun } = formatItem(item);
    const embed = new EmbedBuilder()
      .setDescription(`**${authorName}**\n\n${body}`)
      .setColor(DARK_GRAY)
      .setFooter({
        text: `${actionWord} ${formatTimeAgo(item.timestamp)} • ${idx + 1}/${snipes.length} ${noun}`,
      });

    const files = [];
    if (imageAttachment?.buffer) {
      files.push(new AttachmentBuilder(imageAttachment.buffer, { name: imageAttachment.name }));
      embed.setImage(`attachment://${imageAttachment.name}`);
    } else if (image) {
      embed.setImage(image);
    }

    return {
      embeds: [embed],
      files,
      attachments: [],
      components: [buildButtons(idx, snipes.length, disabledAll)],
      allowedMentions: { parse: [], repliedUser: false },
    };
  };

  const replyMsg = await message.reply(render(index)).catch(() => null);
  if (!replyMsg) return;

  const collector = replyMsg.createMessageComponentCollector({
    filter: (i) => i.user.id === message.author.id,
    time: 60000,
  });

  collector.on('collect', async (interaction) => {
    if (interaction.customId === 'snipe_close') {
      collector.stop('closed');
      await interaction.message.delete().catch(() => {});
      return;
    }

    if (interaction.customId === 'snipe_prev') {
      if (index > 0) index--;
      await interaction.update(render(index)).catch(() => {});
      return;
    }

    if (interaction.customId === 'snipe_next') {
      if (index < snipes.length - 1) index++;
      await interaction.update(render(index)).catch(() => {});
      return;
    }

    if (interaction.customId === 'snipe_jump') {
      const modalId = `snipe_jump_modal_${replyMsg.id}`;
      const modal = new ModalBuilder()
        .setCustomId(modalId)
        .setTitle(`Jump to (1–${snipes.length})`);
      const input = new TextInputBuilder()
        .setCustomId('snipe_page')
        .setLabel(`Enter number (1 to ${snipes.length})`)
        .setStyle(TextInputStyle.Short)
        .setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(input));

      await interaction.showModal(modal).catch(() => {});
      const submitted = await interaction
        .awaitModalSubmit({
          filter: (m) => m.customId === modalId && m.user.id === message.author.id,
          time: 20000,
        })
        .catch(() => null);

      if (!submitted) return;
      const num = parseInt(submitted.fields.getTextInputValue('snipe_page'), 10);
      if (!isNaN(num) && num >= 1 && num <= snipes.length) {
        index = num - 1;
      }
      await submitted.update(render(index)).catch(() => {});
    }
  });

  collector.on('end', (_, reason) => {
    if (reason === 'closed') return;
    replyMsg.edit({ components: [buildButtons(index, snipes.length, true)] }).catch(() => {});
  });
}

const SNIPE_CMDS = ['snipe', 's'];
const EDIT_CMDS = ['editsnipe', 'es', 'esnipe'];
const REACT_CMDS = ['reactionsnipe', 'rs', 'rsnipe'];
const CLEAR_CMDS = ['clearsnipe', 'cs', 'csnipe'];

module.exports = {
  name: 'snipe',
  aliases: ['s', 'editsnipe', 'es', 'esnipe', 'reactionsnipe', 'rs', 'rsnipe', 'clearsnipe', 'cs', 'csnipe'],
  description: 'View or clear recently deleted/edited messages and removed reactions',
  usage: 's [1-10] | es [1-10] | rs [1-10] | cs [all]',
  messageSnipes,
  editSnipes,
  reactionSnipes,
  pushSnipe,
  recordDeletedMessage,
  MAX_SNIPES,
  runSnipePaginator,
  suppressSnipes,
  isSnipeSuppressed,
  removeSnipesByIds,
  async execute(message, args, client) {
    if (!message.guild) return;

    const firstToken = (message.content.slice(1).trim().split(/\s+/)[0] || 'snipe').toLowerCase();
    const cmd = module.exports.aliases.includes(firstToken) || firstToken === 'snipe'
      ? firstToken
      : 'snipe';

    const cleanArgs = [...args];
    if (cleanArgs[0] && cleanArgs[0].toLowerCase() === cmd) cleanArgs.shift();

    if (CLEAR_CMDS.includes(cmd)) {
      const protectedList = readJSON('./data/protected.json', {})[message.guild.id] || [];
      const authorized =
        hasPermission(message, 'ManageMessages') ||
        isOwner(message.author.id) ||
        protectedList.includes(message.author.id);
      if (!authorized) {
        return sendError(message, 'Access Denied', 'You need **Manage Messages** permission to clear snipes.');
      }

      const clearAll = cleanArgs.includes('all') && authorized;
      if (clearAll) {
        for (const channel of message.guild.channels.cache.values()) {
          if (channel.type !== 0 && channel.type !== 5) continue;
          messageSnipes.delete(channel.id);
          editSnipes.delete(channel.id);
          reactionSnipes.delete(channel.id);
        }
      } else {
        messageSnipes.delete(message.channel.id);
        editSnipes.delete(message.channel.id);
        reactionSnipes.delete(message.channel.id);
      }

      const canReact = message.channel.permissionsFor(message.client.user)?.has('AddReactions');
      if (canReact) {
        return message.react('✅').catch(() => {});
      }
      return sendAction(message, 'Snipe Data Cleared', '✅');
    }

    if (EDIT_CMDS.includes(cmd)) {
      const raw = editSnipes.get(message.channel.id);
      const snipes = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((s) => !s?.author?.bot);
      const startIndex = (parseInt(cleanArgs[0], 10) || 1) - 1;

      return runSnipePaginator(
        message,
        snipes,
        startIndex,
        (snipe) => ({
          authorName: snipe.author?.username || snipe.author?.tag || 'Unknown',
          body: `**Before:** ${snipe.oldContent || '*No content*'}\n**After:** ${snipe.newContent || '*No content*'}`,
          image: null,
          actionWord: 'Edited',
          noun: 'edits',
        }),
        'Nothing to editsnipe.'
      );
    }

    if (REACT_CMDS.includes(cmd)) {
      const raw = reactionSnipes.get(message.channel.id);
      const snipes = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((s) => !s?.user?.bot);
      const startIndex = (parseInt(cleanArgs[0], 10) || 1) - 1;

      return runSnipePaginator(
        message,
        snipes,
        startIndex,
        (snipe) => {
          const emoji = snipe.emoji?.id
            ? `<${snipe.emoji.animated ? 'a' : ''}:${snipe.emoji.name}:${snipe.emoji.id}>`
            : snipe.emoji?.name || '❓';
          const jump = snipe.message?.url ? `[message](${snipe.message.url})` : 'a message';
          return {
            authorName: snipe.user?.username || snipe.user?.tag || 'Unknown',
            body: `Removed ${emoji} from ${jump}`,
            image: null,
            actionWord: 'Removed',
            noun: 'reactions',
          };
        },
        'Nothing to reactionsnipe.'
      );
    }

    // Default: 'snipe / 's
    const raw = messageSnipes.get(message.channel.id);
    const snipes = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((s) => !s?.author?.bot);
    const startIndex = (parseInt(cleanArgs[0], 10) || 1) - 1;

    return runSnipePaginator(
      message,
      snipes,
      startIndex,
      (snipe) => {
        const firstImg = snipe.images?.[0] || null;
        const extraFiles = snipe.otherAttachments?.length ? `\n\n**Files:** ${snipe.otherAttachments.join(', ')}` : '';
        const textBody = snipe.content || (firstImg ? '' : '*No text content*');
        return {
          authorName: snipe.author?.username || snipe.author?.tag || 'Unknown',
          body: `${textBody}${extraFiles}`.trim(),
          image: firstImg?.url || snipe.attachments?.[0] || null,
          imageAttachment: firstImg?.buffer ? firstImg : null,
          actionWord: 'Deleted',
          noun: 'messages',
        };
      },
      'Nothing to snipe.'
    );
  },
};