const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');
const activityService = require('../services/activityService');

const DARK = 0x2B2D31;
const PER_PAGE = 10;
const MEDALS = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];

function getBoard(guildId, mode) {
  if (mode === 'xp') return activityService.getLeaderboard(guildId, Number.MAX_SAFE_INTEGER);
  return activityService.getMessageLeaderboard(guildId);
}

function authorFor(message, client, mode) {
  return {
    name: `${message.guild.name} \u00B7 ${mode === 'messages' ? 'Message' : 'XP'} Leaderboard`,
    iconURL: message.guild.iconURL({ size: 64 }) || client.user.displayAvatarURL({ size: 64 })
  };
}

function formatRow(userId, data, index, mode) {
  const place = index < 3 ? MEDALS[index] : `\`${String(index + 1).padStart(2, '0')}\``;
  if (mode === 'xp') {
    const lvl = activityService.getLevel(data.xp);
    return `${place} <@${userId}> \u2022 \`Lvl ${lvl} \u00B7 ${data.xp.toLocaleString()} XP\``;
  }
  return `${place} <@${userId}> \u2022 \`${(data.messages || 0).toLocaleString()} msgs\``;
}

function buildEmbed(message, client, mode, page) {
  const guildId = message.guild.id;
  const board = getBoard(guildId, mode);
  const totalPages = Math.max(1, Math.ceil(board.length / PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * PER_PAGE;
  const slice = board.slice(start, start + PER_PAGE);

  const userCount = activityService.getMessages(guildId, message.author.id);
  const userRank = activityService.getMessageRank(guildId, message.author.id);

  const description = slice.length
    ? slice.map(([userId, data], i) => formatRow(userId, data, start + i, mode)).join('\n')
    : 'No data recorded yet.';

  const embed = new EmbedBuilder()
    .setColor(DARK)
    .setAuthor(authorFor(message, client, mode))
    .setDescription(description)
    .setFooter({
      text: `Page ${safePage}/${totalPages} \u2022 Your Rank: #${userRank} (${userCount.toLocaleString()} msgs)`
    });

  return { embed, totalPages, page: safePage, empty: board.length === 0 };
}

function makeRows(mode, page, totalPages) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('lb_prev').setEmoji('\u25C0').setStyle(ButtonStyle.Secondary).setDisabled(page <= 1),
      new ButtonBuilder().setCustomId('lb_toggle').setLabel(mode === 'messages' ? '\u2726 XP' : '\u{1F4AC} Messages').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('lb_next').setEmoji('\u25B6').setStyle(ButtonStyle.Secondary).setDisabled(page >= totalPages)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('lb_close').setEmoji('\u2716').setStyle(ButtonStyle.Danger)
    )
  ];
}

module.exports = {
  name: 'leaderboard',
  aliases: ['lb'],
  description: 'Server message / XP leaderboard',
  async execute(message, args, client) {
    if (!message.guild) return;

    let mode = 'messages';
    const cleaned = (args || []).slice();
    if (cleaned[0] && ['lb', 'leaderboard'].includes(cleaned[0].toLowerCase())) cleaned.shift();
    if (cleaned.some(a => String(a).toLowerCase() === 'xp')) mode = 'xp';

    const initial = buildEmbed(message, client, mode, 1);

    if (initial.empty) {
      return message.reply({
        embeds: [initial.embed],
        allowedMentions: { parse: [] }
      }).catch(() => {});
    }

    let page = initial.page;
    let totalPages = initial.totalPages;

    const reply = await message.reply({
      embeds: [initial.embed],
      components: makeRows(mode, page, totalPages),
      allowedMentions: { parse: [] }
    }).catch(() => null);
    if (!reply) return;

    const collector = reply.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 120000
    });

    collector.on('collect', async (i) => {
      if (i.user.id !== message.author.id) {
        return i.reply({ content: 'This leaderboard is not for you.', ephemeral: true }).catch(() => {});
      }

      if (i.customId === 'lb_close') {
        collector.stop();
        return i.update({ components: [] }).catch(() => {});
      }

      if (i.customId === 'lb_toggle') {
        mode = mode === 'messages' ? 'xp' : 'messages';
        page = 1;
      } else if (i.customId === 'lb_prev') {
        page = Math.max(1, page - 1);
      } else if (i.customId === 'lb_next') {
        page = Math.min(totalPages, page + 1);
      }

      const next = buildEmbed(message, client, mode, page);
      page = next.page;
      totalPages = next.totalPages;

      return i.update({
        embeds: [next.embed],
        components: makeRows(mode, page, totalPages)
      }).catch(() => {});
    });

    collector.on('end', () => {
      reply.edit({ components: [] }).catch(() => {});
    });
  }
};