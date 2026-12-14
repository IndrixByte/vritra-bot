const {
  ActionRowBuilder,
  AuditLogEvent,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
} = require('discord.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');

const DARK_BG = 0x2b2d31;
const BLURPLE = 0x5865f2;
const BAN_CONFIG_PATH = './data/ban_config.json';
const BAN_HISTORY_PATH = './data/ban_history.json';
const PAGE_SIZE = 8;

function cleanText(text, max = 140) {
  if (!text) return '';
  const single = String(text).replace(/\s+/g, ' ').trim();
  return single.length > max ? `${single.slice(0, max - 3)}...` : single;
}

function getInvokedCommand(message) {
  const raw = String(message.content || '').trim().split(/\s+/)[0] || '';
  return raw.replace(/^[^a-zA-Z0-9]+/, '').toLowerCase();
}

function recordBanHistory(guildId, userId, entry) {
  if (!guildId || !userId || !entry) return;
  const all = readJSON(BAN_HISTORY_PATH, {});
  if (!all[guildId] || typeof all[guildId] !== 'object') all[guildId] = {};
  const existing = all[guildId][userId];
  if (!existing || (entry.timestamp && (!existing.timestamp || entry.timestamp >= existing.timestamp))) {
    all[guildId][userId] = {
      executorId: entry.executorId || existing?.executorId || null,
      executorTag: entry.executorTag || existing?.executorTag || null,
      executorBot: typeof entry.executorBot === 'boolean' ? entry.executorBot : Boolean(existing?.executorBot),
      reason: entry.reason || existing?.reason || null,
      timestamp: entry.timestamp || existing?.timestamp || null,
    };
    writeJSON(BAN_HISTORY_PATH, all);
  }
}

async function fetchAllBans(guild) {
  const results = [];
  let after;
  for (let page = 0; page < 50; page++) {
    const options = { limit: 1000 };
    if (after) options.after = after;
    const batch = await guild.bans.fetch(options);
    if (!batch || batch.size === 0) break;
    for (const ban of batch.values()) {
      results.push(ban);
    }
    if (batch.size < 1000) break;
    const lastKey = batch.lastKey();
    if (!lastKey || lastKey === after) break;
    after = lastKey;
  }
  return results;
}

async function fetchAllBanAuditLogs(guild) {
  const map = new Map();
  const me = guild.members.me || await guild.members.fetchMe().catch(() => null);
  if (!me?.permissions.has(PermissionsBitField.Flags.ViewAuditLog)) {
    return { map, hasAuditPerms: false };
  }

  let before;
  for (let page = 0; page < 50; page++) {
    const options = { type: AuditLogEvent.MemberBanAdd, limit: 100 };
    if (before) options.before = before;
    const logs = await guild.fetchAuditLogs(options).catch(() => null);
    if (!logs || logs.entries.size === 0) break;

    for (const entry of logs.entries.values()) {
      const targetId = entry.targetId || entry.target?.id;
      if (!targetId || map.has(targetId)) continue;
      map.set(targetId, {
        executorId: entry.executorId || entry.executor?.id || null,
        executorTag: entry.executor?.tag || entry.executor?.username || null,
        executorBot: Boolean(entry.executor?.bot),
        reason: entry.reason || null,
        timestamp: entry.createdTimestamp || null,
      });
    }

    if (logs.entries.size < 100) break;
    const lastId = logs.entries.last()?.id;
    if (!lastId || lastId === before) break;
    before = lastId;
  }

  return { map, hasAuditPerms: true };
}

function buildBanEntryLines(item, index) {
  const tag = item.user.discriminator && item.user.discriminator !== '0'
    ? `${item.user.username}#${item.user.discriminator}`
    : item.user.username;

  let byPart = 'Unknown *(audit log expired)*';
  if (item.executorId) {
    const botTag = item.executorBot ? ' `[BOT]`' : '';
    byPart = `<@${item.executorId}>${botTag}`;
  } else if (item.executorTag) {
    byPart = `**${item.executorTag}**`;
  }

  const timePart = item.timestamp ? ` • <t:${Math.floor(item.timestamp / 1000)}:R>` : '';
  const lines = [
    `**${index + 1}.** **${tag}** (\`${item.user.id}\`)`,
    `Banned by ${byPart}${timePart}`,
  ];
  const reason = cleanText(item.reason, 120);
  if (reason) lines.push(`Reason: ${reason}`);
  return lines.join('\n');
}

function buildListPage(items, page, totalPages, query, totalAll, hasAuditPerms) {
  const start = page * PAGE_SIZE;
  const slice = items.slice(start, start + PAGE_SIZE);
  const titleCount = query ? `${items.length} of ${totalAll}` : `${totalAll}`;
  const header = query
    ? `**Ban History (${titleCount})** — Filter: \`${cleanText(query, 40)}\``
    : `**Ban History (${titleCount})**`;

  const body = slice.map((item, idx) => buildBanEntryLines(item, start + idx)).join('\n\n');
  const footerParts = [`Page ${page + 1}/${totalPages}`];
  if (!hasAuditPerms) footerParts.push('Missing View Audit Log permission');

  return new EmbedBuilder()
    .setColor(DARK_BG)
    .setDescription(`${header}\n\n${body}`.slice(0, 4096))
    .setFooter({ text: footerParts.join(' • ') });
}

function buildPageButtons(page, totalPages, ownerId) {
  if (totalPages <= 1) return [];
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`banlist_prev:${ownerId}`)
        .setLabel('◀ Prev')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page <= 0),
      new ButtonBuilder()
        .setCustomId(`banlist_next:${ownerId}`)
        .setLabel('Next ▶')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1)
    ),
  ];
}

async function handleBanList(message, query) {
  const loadingEmbed = new EmbedBuilder()
    .setColor(DARK_BG)
    .setDescription('Fetching ban history...');
  const statusMsg = await message.reply({ embeds: [loadingEmbed] }).catch(() => null);
  if (!statusMsg) return;

  try {
    const [bans, auditResult] = await Promise.all([
      fetchAllBans(message.guild),
      fetchAllBanAuditLogs(message.guild),
    ]);

    if (bans.length === 0) {
      const emptyEmbed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription('No banned users in this server.');
      return statusMsg.edit({ embeds: [emptyEmbed], components: [] }).catch(() => {});
    }

    const allHistory = readJSON(BAN_HISTORY_PATH, {});
    const guildHistory = (allHistory[message.guild.id] && typeof allHistory[message.guild.id] === 'object')
      ? { ...allHistory[message.guild.id] }
      : {};

    let historyUpdated = false;
    for (const [targetId, auditInfo] of auditResult.map.entries()) {
      const prev = guildHistory[targetId];
      if (!prev || (auditInfo.timestamp && (!prev.timestamp || auditInfo.timestamp >= prev.timestamp))) {
        guildHistory[targetId] = {
          executorId: auditInfo.executorId || prev?.executorId || null,
          executorTag: auditInfo.executorTag || prev?.executorTag || null,
          executorBot: typeof auditInfo.executorBot === 'boolean' ? auditInfo.executorBot : Boolean(prev?.executorBot),
          reason: auditInfo.reason || prev?.reason || null,
          timestamp: auditInfo.timestamp || prev?.timestamp || null,
        };
        historyUpdated = true;
      }
    }

    if (historyUpdated) {
      allHistory[message.guild.id] = guildHistory;
      writeJSON(BAN_HISTORY_PATH, allHistory);
    }

    const enriched = bans.map((ban) => {
      const audit = auditResult.map.get(ban.user.id);
      const cached = guildHistory[ban.user.id];
      const meta = audit || cached || {};
      return {
        user: ban.user,
        reason: ban.reason || meta.reason || null,
        executorId: meta.executorId || null,
        executorTag: meta.executorTag || null,
        executorBot: Boolean(meta.executorBot),
        timestamp: meta.timestamp || null,
      };
    });

    enriched.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    const q = String(query || '').trim().toLowerCase();
    const filtered = q
      ? enriched.filter((item) => {
          const uname = (item.user.username || '').toLowerCase();
          const tag = (item.user.tag || '').toLowerCase();
          const uid = item.user.id;
          const exId = item.executorId || '';
          const exTag = (item.executorTag || '').toLowerCase();
          const reason = (item.reason || '').toLowerCase();
          return (
            uname.includes(q) ||
            tag.includes(q) ||
            uid.includes(q) ||
            exId.includes(q) ||
            exTag.includes(q) ||
            reason.includes(q)
          );
        })
      : enriched;

    if (filtered.length === 0) {
      const noMatch = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription(`No bans matching \`${cleanText(query, 50)}\`.`);
      return statusMsg.edit({ embeds: [noMatch], components: [] }).catch(() => {});
    }

    let page = 0;
    const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

    await statusMsg.edit({
      embeds: [buildListPage(filtered, page, totalPages, query, enriched.length, auditResult.hasAuditPerms)],
      components: buildPageButtons(page, totalPages, message.author.id),
    }).catch(() => {});

    if (totalPages <= 1) return;

    const collector = statusMsg.createMessageComponentCollector({ time: 120_000 });
    collector.on('collect', async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({ content: 'Only the command author can use these buttons.', ephemeral: true }).catch(() => {});
      }
      if (interaction.customId.startsWith('banlist_prev:')) page = Math.max(0, page - 1);
      if (interaction.customId.startsWith('banlist_next:')) page = Math.min(totalPages - 1, page + 1);
      await interaction.update({
        embeds: [buildListPage(filtered, page, totalPages, query, enriched.length, auditResult.hasAuditPerms)],
        components: buildPageButtons(page, totalPages, message.author.id),
      }).catch(() => {});
    });

    collector.on('end', () => {
      statusMsg.edit({ components: [] }).catch(() => {});
    });
  } catch (error) {
    console.error('Ban list error:', error);
    const errEmbed = new EmbedBuilder()
      .setColor(DARK_BG)
      .setDescription('✗ Could not fetch the ban list.');
    return statusMsg.edit({ embeds: [errEmbed], components: [] }).catch(() => {});
  }
}

async function resolveBanTarget(message, rawArg, client) {
  const mentioned = message.mentions.users.first();
  if (mentioned) return mentioned;
  if (!rawArg) return null;

  const idMatch = rawArg.match(/^(?:<@!?)?(\d{17,20})>?$/);
  if (idMatch) {
    return client.users.fetch(idMatch[1]).catch(() => null);
  }

  const needle = rawArg.toLowerCase();
  const exact = message.guild.members.cache.find((m) => {
    const u = m.user;
    return (
      u.username.toLowerCase() === needle ||
      u.tag.toLowerCase() === needle ||
      (u.globalName && u.globalName.toLowerCase() === needle)
    );
  });
  return exact ? exact.user : null;
}

module.exports = {
  name: 'ban',
  aliases: ['b', 'banlist', 'bans'],
  description: 'Ban a user or view full server ban history',
  usage: 'ban <@user|id|list [query]> [reason]',
  permissions: 'BanMembers',

  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'BanMembers')) {
      const embed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription('✗ You need **Ban Members** permission.');
      return message.reply({ embeds: [embed] })
        .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
        .catch(() => {});
    }

    const invoked = getInvokedCommand(message);
    const sub = args[0]?.toLowerCase();

    if (invoked === 'banlist' || invoked === 'bans') {
      return handleBanList(message, args.join(' '));
    }

    if (sub === 'list' || sub === 'ls' || sub === 'history') {
      return handleBanList(message, args.slice(1).join(' '));
    }

    if (sub === 'check' || sub === 'info') {
      const query = args.slice(1).join(' ');
      if (!query) {
        const embed = new EmbedBuilder()
          .setColor(DARK_BG)
          .setDescription('Usage: `ban check <user|id>`');
        return message.reply({ embeds: [embed] }).catch(() => {});
      }
      return handleBanList(message, query);
    }

    const user = await resolveBanTarget(message, args[0], client);
    if (!user) {
      const embed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription('Usage: `ban @user [reason]` or `ban list [filter]`');
      return message.reply({ embeds: [embed] })
        .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
        .catch(() => {});
    }

    if (user.id === message.author.id) {
      const embed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription('✗ You cannot ban yourself.');
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const member = await message.guild.members.fetch(user.id).catch(() => null);
    if (member) {
      if (!member.bannable) {
        const embed = new EmbedBuilder()
          .setColor(DARK_BG)
          .setDescription('✗ I cannot ban that user.');
        return message.reply({ embeds: [embed] })
          .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
          .catch(() => {});
      }
      if (
        message.author.id !== message.guild.ownerId &&
        member.roles.highest.position >= message.member.roles.highest.position
      ) {
        const embed = new EmbedBuilder()
          .setColor(DARK_BG)
          .setDescription('✗ Cannot ban someone with a higher or equal role.');
        return message.reply({ embeds: [embed] })
          .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
          .catch(() => {});
      }
    }

    const reason = args.slice(1).join(' ').trim();
    const config = readJSON(BAN_CONFIG_PATH, {});
    const guildCfg = config[message.guild.id] || { deleteDays: 0, dmUser: false };
    const deleteMessageSeconds = Math.max(0, Math.min(7, Number(guildCfg.deleteDays) || 0)) * 86400;

    try {
      if (guildCfg.dmUser && member) {
        const dmEmbed = new EmbedBuilder()
          .setColor(DARK_BG)
          .setDescription(
            reason
              ? `You were banned from **${message.guild.name}**.\nReason: ${reason}`
              : `You were banned from **${message.guild.name}**.`
          );
        await user.send({ embeds: [dmEmbed] }).catch(() => {});
      }

      const auditReason = reason ? `${message.author.tag}: ${reason}` : `Banned by ${message.author.tag}`;
      await message.guild.members.ban(user, { reason: auditReason, deleteMessageSeconds });

      recordBanHistory(message.guild.id, user.id, {
        executorId: message.author.id,
        executorTag: message.author.tag,
        executorBot: false,
        reason: reason || null,
        timestamp: Date.now(),
      });

      const embed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription(
          reason
            ? `✓ **${user.tag}** was banned. • Reason: ${reason}`
            : `✓ **${user.tag}** was banned.`
        );
      return message.reply({ embeds: [embed] }).catch(() => {});
    } catch (error) {
      console.error('Ban error:', error);
      const embed = new EmbedBuilder()
        .setColor(DARK_BG)
        .setDescription('✗ Failed to ban user.');
      return message.reply({ embeds: [embed] })
        .then((m) => setTimeout(() => m.delete().catch(() => {}), 5000))
        .catch(() => {});
    }
  },
};