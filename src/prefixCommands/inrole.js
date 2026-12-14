const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } = require('discord.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveRole } = require('../utils/resolve.js');

const PER_PAGE = 10;

function getSortKey(member) {
    const name = (member.user.username || '').toLowerCase();
    
    // Find the first English letter A-Z
    const match = name.match(/[a-z]/);
    
    if (match) {
        // If they have an English letter, sort by that letter, then by their full name
        return match[0] + name;
    }
    
    // If they have NO English letters (only symbols/emojis), push them to the very bottom
    return 'zzzzzzzzzz' + name;
}

function blendColor(roles) {
  const colored = roles.filter(r => r.color && r.color > 0);
  if (colored.length === 1) return colored[0].color;
  if (colored.length >= 2) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const role of colored) {
      const c = role.color;
      r += (c >> 16) & 0xff;
      g += (c >> 8) & 0xff;
      b += c & 0xff;
    }
    const n = colored.length;
    return ((Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n));
  }
  return COLORS.darkGray;
}

async function getUsername(m, client) {
  const name = m.displayName || m.user?.username || (await client.users.fetch(m.id).catch(() => null))?.username || m.id;
  return name;
}

function sortMembers(members, descending = false) {
    const sorted = [...members].sort((a, b) => {
        const keyA = getSortKey(a);
        const keyB = getSortKey(b);
        if (keyA < keyB) return -1;
        if (keyA > keyB) return 1;
        return 0;
    });
    return descending ? sorted.reverse() : sorted;
}

function escapeMarkdown(text) {
  return text.replace(/[*_~`>#|]/g, '\\$&');
}

async function buildEmbed(message, client, roles, members, page, descending, color) {
  const total = members.length;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * PER_PAGE;
  const slice = members.slice(start, start + PER_PAGE);

  const sortLabel = descending ? 'Z\u2013A' : 'A\u2013Z';
  const lines = await Promise.all(slice.map(async (m, i) => {
    const name = escapeMarkdown(m.user.username);
    return `\`${String(start + i + 1).padStart(2, '0')}\` **${name}**`;
  }));
  const description = slice.length ? lines.join('\n') : 'No members found.';

  return new EmbedBuilder()
    .setTitle(`Members in ${roles.map(r => r.name).join(' + ')}`)
    .setDescription(description)
    .setColor(color)
    .setFooter({ text: `Page ${safePage}/${totalPages} \u2022 ${total} member(s) \u2022 Sort: ${sortLabel}` });
}

function makeRow(page, totalPages) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ir_prev').setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(page <= 1),
    new ButtonBuilder().setCustomId('ir_sort').setLabel('Sort').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ir_next').setLabel('Next').setStyle(ButtonStyle.Primary).setDisabled(page >= totalPages),
    new ButtonBuilder().setCustomId('ir_close').setLabel('Close').setStyle(ButtonStyle.Danger)
  );
}

module.exports = {
  name: 'inrole',
  aliases: [],
  description: 'List all members with the given role(s)',
  async execute(message, args, client) {
    if (!message.guild) {
      return message.reply({ embeds: [new EmbedBuilder().setColor('#2B2D31').setDescription('✕ **Server Only**\n> This command only works in servers.')] }).catch(() => {});
    }

    const raw = args.join(' ').replace(/\binrole\b/gi, '');
    const queries = raw.split(',').map(q => q.trim()).filter(Boolean);
    if (!queries.length) {
      return sendError(message, 'Invalid Role', 'Usage: `inrole <role1> [, role2...]`');
    }

    const roles = [];
    const seen = new Set();
    for (const query of queries) {
      const role = await resolveRole(message.guild, query);
      if (!role) {
        return sendError(message, 'Invalid Role', 'Usage: `inrole <role1> [, role2...]`');
      }
      if (seen.has(role.id)) continue;
      seen.add(role.id);
      roles.push(role);
    }

    const color = blendColor(roles);

    let members;
    if (message.guild.members.cache.size < message.guild.memberCount) {
      members = await message.guild.members.fetch().catch(() => message.guild.members.cache);
    } else {
      members = message.guild.members.cache;
    }

    let isDescending = false;
    const filteredMembers = [...members.values()].filter(m => roles.every(r => m.roles.cache.has(r.id)));
    const sortedMembers = sortMembers(filteredMembers, isDescending);

    const embed = await buildEmbed(message, client, roles, sortedMembers, 1, isDescending, color);

    if (sortedMembers.length === 0) {
      return message.reply({
        embeds: [brandEmbed(embed, client)],
        allowedMentions: { parse: [], repliedUser: false }
      }).catch(() => {});
    }

    const totalPages = Math.max(1, Math.ceil(sortedMembers.length / PER_PAGE));
    const reply = await message.reply({
      embeds: [brandEmbed(embed, client)],
      components: [makeRow(1, totalPages)],
      allowedMentions: { parse: [], repliedUser: false }
    }).catch(() => null);
    if (!reply) return;

    let page = 1;

    const collector = reply.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 120000
    });

    collector.on('collect', async (i) => {
      if (i.user.id !== message.author.id) {
        return i.reply({ content: 'This list is not for you.', ephemeral: true }).catch(() => {});
      }

      if (i.customId === 'ir_close') {
        collector.stop();
        return i.update({ components: [] }).catch(() => {});
      }

      if (i.customId === 'ir_sort') {
        isDescending = !isDescending;
        page = 1;
      } else if (i.customId === 'ir_prev') {
        page = Math.max(1, page - 1);
      } else if (i.customId === 'ir_next') {
        page = Math.min(totalPages, page + 1);
      }

      const filteredMembers = [...members.values()].filter(m => roles.every(r => m.roles.cache.has(r.id)));
      const nextMembers = sortMembers(filteredMembers, isDescending);
      const next = await buildEmbed(message, client, roles, nextMembers, page, isDescending, color);

      return i.update({
        embeds: [brandEmbed(next, client)],
        components: [makeRow(page, totalPages)]
      }).catch(() => {});
    });

    collector.on('end', () => {
      reply.edit({ components: [] }).catch(() => {});
    });
  }
};