const axios = require('axios');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const SOCIAL_LINKS_PATH = './data/social_links.json';

const PLATFORMS = {
  instagram: { aliases: ['ig'], fetchUrl: (h) => `https://instagram.com/${h}/`, label: 'Instagram' },
  tiktok: { aliases: ['tt'], fetchUrl: (h) => `https://tiktok.com/@${h}`, label: 'TikTok' },
  youtube: { aliases: ['yt'], fetchUrl: (h) => `https://youtube.com/@${h}`, label: 'YouTube' },
};

function normalizePlatform(input) {
  const q = String(input).toLowerCase();
  for (const [key, info] of Object.entries(PLATFORMS)) {
    if (key === q || info.aliases.includes(q)) return key;
  }
  return null;
}

function extractHandle(input, platform) {
  const info = PLATFORMS[platform];
  let s = String(input).trim();
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      const pathname = u.pathname.replace(/\/$/, '');
      if (platform === 'instagram') {
        const m = pathname.match(/^\/([^\/]+)$/);
        return m ? m[1] : null;
      }
      if (platform === 'tiktok' || platform === 'youtube') {
        const m = pathname.match(/^\/@([^\/]+)$/);
        return m ? m[1] : null;
      }
    }
  } catch {}
  return s.replace(/^@+/, '') || null;
}

function platformUrl(platform, handle) {
  return PLATFORMS[platform].fetchUrl(handle);
}

function generateCode() {
  return 'VRITRA-' + Math.floor(100000 + Math.random() * 900000);
}

function loadLinks() {
  return readJSON(SOCIAL_LINKS_PATH, {});
}

function saveLinks(data) {
  writeJSON(SOCIAL_LINKS_PATH, data);
}

function getUserLinks(data, userId) {
  return data[userId] || {};
}

function buildLinksEmbed(user, links) {
  const desc = Object.entries(PLATFORMS).map(([key, info]) => {
    const entry = links[key];
    if (!entry) return `**${info.label}** — Not linked`;
    const badge = entry.verified ? '✓ Verified' : 'Unverified';
    return `**${info.label}** — [${entry.handle}](${entry.url}) • ${badge}`;
  }).join('\n');

  return brandEmbed(new EmbedBuilder()
    .setTitle(`Social Links — ${user.tag}`)
    .setDescription(desc || '*No linked social accounts.*')
    .setThumbnail(user.displayAvatarURL({ size: 128 }))
    .setColor(COLORS.darkGray)
    .setFooter({ text: `Usage: 'link <platform> <handle|url> • 'link remove <platform>` }), user.client);
}

module.exports = {
  name: 'link',
  aliases: ['socials', 'links'],
  description: 'Link and verify social media accounts',
  usage: 'link <platform> <handle|url>',
  permissions: 'Everyone',
  async execute(message, args, client) {
    const user = message.author;
    const links = loadLinks();
    const userLinks = getUserLinks(links, user.id);

    if (args[0] === 'remove') {
      const platform = normalizePlatform(args[1]);
      if (!platform) return sendError(message, 'Invalid Platform', `Supported: ${Object.entries(PLATFORMS).map(([k, i]) => `\`${k}\` (\`${i.aliases.join(', ')}\`)`).join(', ')}`);
      if (!userLinks[platform]) return sendError(message, 'Not Linked', `${PLATFORMS[platform].label} is not linked.`);
      delete userLinks[platform];
      saveLinks(links);
      return message.reply({ embeds: [brandEmbed(new EmbedBuilder()
        .setDescription(`> Unlinked ${PLATFORMS[platform].label}.`)
        .setColor(COLORS.darkGray), client)], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    const platform = normalizePlatform(args[0]);
    const handleInput = args.slice(1).join(' ');

    if (!platform || !handleInput) {
      return message.reply({ embeds: [buildLinksEmbed(user, userLinks)], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    const handle = extractHandle(handleInput, platform);
    if (!handle) return sendError(message, 'Invalid Handle', `Could not extract a ${PLATFORMS[platform].label} handle from \`${handleInput}\`.`);
    const url = platformUrl(platform, handle);
    const code = generateCode();

    links[user.id] = links[user.id] || {};
    links[user.id][platform] = { handle, url, verified: false, code, updatedAt: Date.now() };
    saveLinks(links);

    const embed = brandEmbed(new EmbedBuilder()
      .setTitle('Verify Your Social Account')
      .setDescription(`Link your ${PLATFORMS[platform].label} account:\n**Handle:** ${handle}\n**URL:** <${url}>\n\nA verification code \`${code}\` has been generated. Add it to your profile bio, then click **✓ Verify Bio** below.`)
      .setColor(COLORS.darkGray)
    , client);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`verifybio_${user.id}_${platform}`)
        .setLabel('✓ Verify Bio')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`modapprove_${user.id}_${platform}`)
        .setLabel('Mod Approve')
        .setStyle(ButtonStyle.Secondary)
    );

    const sent = await message.reply({ embeds: [embed], components: [row], allowedMentions: { repliedUser: false } }).catch(() => null);
    if (!sent) return;

    const collector = sent.createMessageComponentCollector({ time: 120000 });

    collector.on('collect', async (i) => {
      if (!['verifybio', 'modapprove'].some(p => i.customId.startsWith(`${p}_`))) return;
      const [action, targetUserId, targetPlatform] = i.customId.split('_');
      if (action === 'verifybio' && i.user.id !== targetUserId) {
        return i.reply({ content: 'Only the link author can verify this account.', ephemeral: true }).catch(() => {});
      }
      if (action === 'modapprove') {
        if (!message.guild || !i.member.permissions.has('ManageGuild')) {
          return i.reply({ content: 'You need Manage Server permission to approve links.', ephemeral: true }).catch(() => {});
        }
      }

      await i.deferUpdate().catch(() => {});

      const current = loadLinks();
      const entry = current[targetUserId]?.[targetPlatform];
      if (!entry) {
        return i.editReply({ embeds: [brandEmbed(new EmbedBuilder()
          .setDescription('> Verification session expired or invalid.')
          .setColor(COLORS.darkGray), client)], components: [] }).catch(() => {});
      }

      if (action === 'verifybio') {
        let verified = false;
        let blocked = false;
        try {
          const fetchUrl = PLATFORMS[targetPlatform].fetchUrl(entry.handle);
          const res = await axios.get(fetchUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' },
            timeout: 15000,
          });
          const html = res.data || '';
          if (html.includes(entry.code)) verified = true;
        } catch (err) {
          const status = err.response ? err.response.status : 0;
          if (status === 403 || status === 429 || (err.message && err.message.includes('blocked'))) {
            blocked = true;
          }
        }

        if (verified) {
          entry.verified = true;
          entry.code = undefined;
          entry.updatedAt = Date.now();
          saveLinks(current);
          return i.editReply({ embeds: [brandEmbed(new EmbedBuilder()
            .setTitle('✓ Verified')
            .setDescription(`${PLATFORMS[targetPlatform].label} account \`${entry.handle}\` is now verified.`)
            .setColor(COLORS.gold), client)], components: [] }).catch(() => {});
        }

        if (blocked) {
          entry.verified = false;
          entry.code = undefined;
          entry.updatedAt = Date.now();
          saveLinks(current);
          return i.editReply({ embeds: [brandEmbed(new EmbedBuilder()
            .setTitle('Scrape Blocked')
            .setDescription(`${PLATFORMS[targetPlatform].label} blocked the profile scrape (403/login wall). The link is saved as **Unverified**. A server moderator with **Manage Server** can click **Mod Approve** to verify it manually.`)
            .setColor(COLORS.gold), client)], components: [] }).catch(() => {});
        }

        return i.editReply({ embeds: [brandEmbed(new EmbedBuilder()
          .setTitle('Verification Failed')
          .setDescription(`Could not find verification code \`${entry.code}\` on your ${PLATFORMS[targetPlatform].label} profile. Add it to your bio and try again.`)
          .setColor(COLORS.red), client)], components: [row] }).catch(() => {});
      }

      // modapprove
      entry.verified = true;
      entry.code = undefined;
      entry.updatedAt = Date.now();
      saveLinks(current);
      return i.editReply({ embeds: [brandEmbed(new EmbedBuilder()
        .setTitle('Mod Approved')
        .setDescription(`${PLATFORMS[targetPlatform].label} account \`${entry.handle}\` has been manually verified by a moderator.`)
        .setColor(COLORS.gold), client)], components: [] }).catch(() => {});
    });

    collector.on('end', () => {
      sent.edit({ components: [] }).catch(() => {});
    });
  },
};
