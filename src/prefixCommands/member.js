const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { readJSON } = require('../utils/storage.js');
const { getTitle } = require('../utils/titles.js');
const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const JOIN_LEAVES_PATH = './data/join_leaves.json';
const DOSSIER_PATH = './data/dossier.json';
const MODLOG_PATH = './data/modlog.json';

module.exports = {
  name: 'member',
  aliases: ['userinfo', 'ui', 'whois'],
  description: 'Show member info',
  async execute(message, args, client) {
    if (args[0] && ['member', 'userinfo', 'ui', 'whois'].includes(String(args[0]).toLowerCase())) {
      args.shift();
    }

    const target = args.length
      ? await resolveUser(client, message.guild, args.join(' '))
      : message.author;
    if (!target) return sendError(message, 'Not Found', 'User not found.');

    const user = target;
    const fetchedUser = await client.users.fetch(user.id, { force: true }).catch(() => user);
    const member = message.guild ? await message.guild.members.fetch(user.id).catch(() => null) : null;

    const isProtected = (() => {
      try {
        const protectedUsers = require('../../data/protected.json');
        return Object.values(protectedUsers ?? {}).some(ids => Array.isArray(ids) && ids.includes(user.id));
      } catch { return false; }
    })();

    const roles = member
      ? [...member.roles.cache.values()].filter(r => r.id !== message.guild.id)
      : [];
    roles.sort((a, b) => b.position - a.position);
    const roleColor = roles.find(r => r.hexColor !== '#000000')?.color;
    const embedColor = roleColor ?? 0x2B2D31;

    let joinPos = null;
    if (member && message.guild) {
      joinPos = [...message.guild.members.cache.values()]
        .sort((a, b) => (a.joinedTimestamp ?? 0) - (b.joinedTimestamp ?? 0))
        .findIndex(m => m.id === user.id) + 1;
    }

    const titleObj = message.guild ? getTitle(message.guild.id, user.id) : null;

    const buildOverview = () => {
      const embed = new EmbedBuilder()
        .setColor(embedColor)
        .setAuthor({ name: `${member?.displayName || user.globalName || user.username} (@${user.username})`, iconURL: (member || user).displayAvatarURL({ size: 128 }) })
        .setThumbnail(user.displayAvatarURL({ size: 512 }))
        .addFields(
          { name: 'Display Name', value: member?.displayName || user.globalName || user.username, inline: true },
          { name: 'Username', value: user.tag, inline: true },
          { name: 'Created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Joined', value: member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Not in server', inline: true },
          { name: 'Join Position', value: joinPos && joinPos > 0 ? `#${joinPos}` : 'Not in server', inline: true },
          { name: 'Top Role', value: roles.length ? roles[0].toString() : 'None', inline: true },
        );
      
      if (titleObj) {
        embed.addFields({ name: 'Title', value: `**${titleObj.title}** \`${titleObj.color}\``, inline: false });
      }
      
      embed.addFields({ name: 'Protected/Booster', value: `${isProtected ? 'Protected' : 'Not Protected'} • ${member?.premiumSinceTimestamp ? 'Booster' : 'Not Booster'}`, inline: false });
      
      if (fetchedUser.banner) embed.setImage(fetchedUser.bannerURL({ size: 1024 }));
      embed.setFooter({ text: `ID: ${user.id}` });
      return embed;
    };

    const buildRoles = () => {
      let text = '';
      let shown = 0;
      for (const role of roles) {
        const entry = role.toString();
        const add = text ? entry.length + 2 : entry.length;
        if (text.length + add > 3800) break;
        text = text ? `${text}, ${entry}` : entry;
        shown++;
      }
      const remaining = roles.length - shown;
      let value = text || 'None';
      if (remaining > 0) value += `\n+${remaining} more`;
      return new EmbedBuilder()
        .setColor(embedColor)
        .setTitle(`Roles [${roles.length}]`)
        .setDescription(value)
        .setThumbnail(user.displayAvatarURL({ size: 128 }));
    };

    const buildJoinLeaves = () => {
      let entries = [];
      try {
        const data = readJSON(JOIN_LEAVES_PATH, {});
        entries = (data?.[message.guild?.id]?.[user.id] || []).slice(-10);
      } catch {}
      const lines = entries.map(e => `${e.type === 'join' ? '📥 Join' : '📤 Leave'} — <t:${Math.floor(e.at / 1000)}:R>`).join('\n') || 'No records.';
      return new EmbedBuilder()
        .setColor(embedColor)
        .setTitle('Join/Leave Logs')
        .setDescription(lines);
    };

    const buildBanInfo = async () => {
      let banStatus = 'Not currently banned';
      let reason = '';
      if (message.guild && message.guild.members.me?.permissions?.has('BanMembers')) {
        try {
          const ban = await message.guild.bans.fetch(user.id).catch(() => null);
          if (ban) { banStatus = 'Currently banned'; reason = ban.reason || 'No reason'; }
        } catch {}
      }
      let past = '';
      for (const p of [DOSSIER_PATH, MODLOG_PATH]) {
        try {
          const data = readJSON(p, {});
          if (data?.[user.id]) past += `\n${p}: ${JSON.stringify(data[user.id]).slice(0, 500)}`;
        } catch {}
      }
      return new EmbedBuilder()
        .setColor(embedColor)
        .setTitle('Ban Info')
        .setDescription(`${banStatus}${reason ? ` — ${reason}` : ''}${past ? `\n\nPast records:${past}` : ''}`);
    };

    const buildLinks = () => {
      let links = {};
      try { links = readJSON('./data/social_links.json', {})[user.id] || {}; } catch {}
      const platforms = ['instagram', 'tiktok', 'youtube'];
      const labels = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };
      const lines = platforms.map(pl => {
        const e = links[pl];
        if (!e) return `**${labels[pl]}** — Not linked`;
        return `**${labels[pl]}** — ${e.url} • ${e.verified ? '✓ Verified' : 'Unverified'}`;
      }).join('\n');
      return new EmbedBuilder().setColor(embedColor).setTitle('Links').setDescription(lines);
    };

    const select = new StringSelectMenuBuilder()
      .setCustomId(`member_section_${message.author.id}_${user.id}`)
      .setPlaceholder('Select a section')
      .addOptions([
        { label: '◈ Overview', value: 'overview' },
        { label: '⛨ Roles', value: 'roles' },
        { label: '⇄ Join/Leave Logs', value: 'joinleaves' },
        { label: '⊘ Ban Info', value: 'baninfo' },
        { label: '⛓ Links', value: 'links' },
      ]);

    const closeBtn = new ButtonBuilder().setCustomId(`member_close_${message.author.id}_${user.id}`).setLabel('✖').setStyle(ButtonStyle.Danger);

    const row1 = new ActionRowBuilder().addComponents(select);
    const row2 = new ActionRowBuilder().addComponents(closeBtn);

    const sent = await message.reply({ embeds: [buildOverview()], components: [row1, row2], allowedMentions: { repliedUser: false } }).catch(() => null);
    if (!sent) return;

    const collector = sent.createMessageComponentCollector({ time: 120000 });
    collector.on('collect', async (i) => {
      if (i.user.id !== message.author.id) {
        return i.reply({ content: 'This menu is not for you.', ephemeral: true }).catch(() => {});
      }
      if (i.customId === `member_close_${message.author.id}_${user.id}`) {
        collector.stop();
        return i.update({ components: [] }).catch(() => {});
      }
      if (!i.isStringSelectMenu()) return;
      await i.deferUpdate().catch(() => {});
      const val = i.values[0];
      let embed;
      if (val === 'overview') embed = buildOverview();
      else if (val === 'roles') embed = buildRoles();
      else if (val === 'joinleaves') embed = buildJoinLeaves();
      else if (val === 'baninfo') embed = await buildBanInfo();
      else if (val === 'links') embed = buildLinks();
      if (embed) await i.editReply({ embeds: [embed], components: [row1, row2] }).catch(() => {});
    });
    collector.on('end', () => { sent.edit({ components: [] }).catch(() => {}); });
  },
};