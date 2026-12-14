const axios = require('axios');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const DARK_BG = 0x2b2d31;
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'en-US,en;q=0.9',
};

function cleanText(text, max = 90) {
  if (!text) return 'Image Result';
  const s = String(text).replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 3)}...` : s;
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

function isValidImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (!/^https?:\/\//i.test(url)) return false;
  const lower = url.toLowerCase();
  if (lower.endsWith('.svg') || lower.includes('.svg?')) return false;
  return true;
}

async function searchSerper(query, safe) {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) return null;

  const res = await axios.post(
    'https://google.serper.dev/images',
    { q: query, num: 60, safe: safe ? 'active' : 'off' },
    {
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      timeout: 8000,
    }
  );

  const items = Array.isArray(res.data?.images) ? res.data.images : [];
  return items
    .filter((i) => isValidImageUrl(i.imageUrl))
    .map((i) => ({
      title: cleanText(i.title || query),
      imageUrl: i.imageUrl,
      sourceUrl: i.link || i.imageUrl,
      domain: i.domain || getDomain(i.link || i.imageUrl),
      engine: 'Google Images',
    }));
}

async function searchGoogleCSE(query, safe) {
  const key = process.env.GOOGLE_API_KEY;
  const cx = process.env.GOOGLE_CSE_ID;
  if (!key || !cx) return null;

  const res = await axios.get('https://www.googleapis.com/customsearch/v1', {
    params: {
      key,
      cx,
      q: query,
      searchType: 'image',
      num: 10,
      safe: safe ? 'active' : 'off',
    },
    timeout: 8000,
  });

  const items = Array.isArray(res.data?.items) ? res.data.items : [];
  return items
    .filter((i) => isValidImageUrl(i.link))
    .map((i) => ({
      title: cleanText(i.title || query),
      imageUrl: i.link,
      sourceUrl: i.image?.contextLink || i.link,
      domain: i.displayLink || getDomain(i.image?.contextLink || i.link),
      engine: 'Google Images',
    }));
}

async function searchDuckDuckGo(query, safe) {
  const tokenRes = await axios.get('https://duckduckgo.com/', {
    params: { q: query },
    headers: HEADERS,
    timeout: 8000,
  });

  const html = String(tokenRes.data || '');
  const vqdMatch =
    html.match(/vqd=["']([^"']+)["']/) ||
    html.match(/vqd=([0-9-]+)&/);
  if (!vqdMatch) return [];

  const vqd = vqdMatch[1];
  const imgRes = await axios.get('https://duckduckgo.com/i.js', {
    params: {
      l: 'us-en',
      o: 'json',
      q: query,
      vqd,
      f: ',,,',
      p: safe ? '1' : '-1',
    },
    headers: {
      ...HEADERS,
      Referer: 'https://duckduckgo.com/',
    },
    timeout: 8000,
  });

  const items = Array.isArray(imgRes.data?.results) ? imgRes.data.results : [];
  return items
    .filter((i) => isValidImageUrl(i.image))
    .map((i) => ({
      title: cleanText(i.title || query),
      imageUrl: i.image,
      sourceUrl: i.url || i.image,
      domain: getDomain(i.url || i.image),
      engine: 'Web Images',
    }));
}

async function searchImages(query, safe) {
  const serper = await searchSerper(query, safe).catch(() => null);
  if (serper && serper.length > 0) return serper;

  const google = await searchGoogleCSE(query, safe).catch(() => null);
  if (google && google.length > 0) return google;

  const ddg = await searchDuckDuckGo(query, safe).catch(() => []);
  return ddg;
}

function buildEmbed(results, page, safe) {
  const item = results[page];
  const safeText = safe ? 'Safe Mode' : 'Unfiltered';
  return new EmbedBuilder()
    .setColor(DARK_BG)
    .setTitle(item.title)
    .setURL(item.sourceUrl)
    .setDescription(`\`${item.domain}\` • [Original](${item.imageUrl})`)
    .setImage(item.imageUrl)
    .setFooter({
      text: `${page + 1} / ${results.length} • ${item.engine} (${safeText})`,
    });
}

function buildButtons(page, total, ownerId, disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`img_prev:${ownerId}`)
        .setLabel('◀')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || total <= 1 || page <= 0),
      new ButtonBuilder()
        .setCustomId(`img_next:${ownerId}`)
        .setLabel('▶')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || total <= 1 || page >= total - 1),
      new ButtonBuilder()
        .setCustomId(`img_jump:${ownerId}`)
        .setLabel(`${page + 1}/${total}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || total <= 1),
      new ButtonBuilder()
        .setCustomId(`img_close:${ownerId}`)
        .setLabel('✕')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(disabled)
    ),
  ];
}

module.exports = {
  name: 'image',
  aliases: ['img', 'pic'],
  description: 'Search for images',
  usage: 'image <query>',

  async execute(message, args) {
    const query = args.join(' ').trim();
    if (!query) {
      const embed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription('Usage: `image <search term>`');
      return message.reply({ embeds: [embed] })
        .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
        .catch(() => {});
    }

    const safe = !message.channel?.nsfw;
    const statusMsg = await message.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(DARK_BG)
          .setDescription(`Searching for **${cleanText(query, 60)}**...`),
      ],
    }).catch(() => null);
    if (!statusMsg) return;

    const results = await searchImages(query, safe);
    if (!results || results.length === 0) {
      return statusMsg.edit({
        embeds: [
          new EmbedBuilder()
            .setColor(DARK_BG)
            .setDescription(`No images found for **${cleanText(query, 60)}**.`),
        ],
        components: [],
      }).catch(() => {});
    }

    let page = 0;
    await statusMsg.edit({
      embeds: [buildEmbed(results, page, safe)],
      components: buildButtons(page, results.length, message.author.id),
    }).catch(() => {});

    const collector = statusMsg.createMessageComponentCollector({ time: 180_000 });

    collector.on('collect', async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({
          content: 'Only the command author can use these buttons.',
          ephemeral: true,
        }).catch(() => {});
      }

      if (interaction.customId.startsWith('img_close:')) {
        collector.stop('closed');
        return statusMsg.delete().catch(() => {});
      }

      if (interaction.customId.startsWith('img_prev:')) {
        page = Math.max(0, page - 1);
        return interaction.update({
          embeds: [buildEmbed(results, page, safe)],
          components: buildButtons(page, results.length, message.author.id),
        }).catch(() => {});
      }

      if (interaction.customId.startsWith('img_next:')) {
        page = Math.min(results.length - 1, page + 1);
        return interaction.update({
          embeds: [buildEmbed(results, page, safe)],
          components: buildButtons(page, results.length, message.author.id),
        }).catch(() => {});
      }

      if (interaction.customId.startsWith('img_jump:')) {
        const modalId = `img_modal_${statusMsg.id}_${Date.now()}`;
        const modal = new ModalBuilder()
          .setCustomId(modalId)
          .setTitle(`Jump to Page (1 - ${results.length})`);

        const input = new TextInputBuilder()
          .setCustomId('page_number')
          .setLabel('Page number')
          .setStyle(TextInputStyle.Short)
          .setPlaceholder(`1 to ${results.length}`)
          .setRequired(true)
          .setMaxLength(4);

        modal.addComponents(new ActionRowBuilder().addComponents(input));
        await interaction.showModal(modal).catch(() => {});

        const submitted = await interaction.awaitModalSubmit({
          filter: (m) => m.customId === modalId && m.user.id === message.author.id,
          time: 30_000,
        }).catch(() => null);

        if (!submitted) return;
        const parsed = parseInt(submitted.fields.getTextInputValue('page_number'), 10);
        if (isNaN(parsed) || parsed < 1 || parsed > results.length) {
          return submitted.reply({
            content: `Enter a number between 1 and ${results.length}.`,
            ephemeral: true,
          }).catch(() => {});
        }

        page = parsed - 1;
        return submitted.update({
          embeds: [buildEmbed(results, page, safe)],
          components: buildButtons(page, results.length, message.author.id),
        }).catch(() => {});
      }
    });

    collector.on('end', (_, reason) => {
      if (reason === 'closed') return;
      statusMsg.edit({
        components: buildButtons(page, results.length, message.author.id, true),
      }).catch(() => {});
    });
  },
};