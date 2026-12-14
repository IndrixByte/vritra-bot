const { EmbedBuilder, AuditLogEvent, PermissionsBitField } = require('discord.js');
const { getOwnerIds } = require('../utils/checkPerms.js');
const { COLORS } = require('../utils/ui.js');

const AUDIT_LOG_EVENTS = {
  [AuditLogEvent.ChannelCreate]: { name: 'Channel Create', color: 0x00ff00, emoji: '➕' },
  [AuditLogEvent.ChannelUpdate]: { name: 'Channel Update', color: 0xffaa00, emoji: '📝' },
  [AuditLogEvent.ChannelDelete]: { name: 'Channel Delete', color: 0xa83232, emoji: '🗑️' },
  [AuditLogEvent.ChannelOverwriteCreate]: { name: 'Channel Overwrite Create', color: 0x00ff00, emoji: '🔒' },
  [AuditLogEvent.ChannelOverwriteUpdate]: { name: 'Channel Overwrite Update', color: 0xffaa00, emoji: '🔓' },
  [AuditLogEvent.ChannelOverwriteDelete]: { name: 'Channel Overwrite Delete', color: 0xa83232, emoji: '🔓' },
  [AuditLogEvent.MemberKick]: { name: 'Member Kick', color: 0xffaa00, emoji: '👢' },
  [AuditLogEvent.MemberBanAdd]: { name: 'Guild Ban Add', color: 0xa83232, emoji: '🔨' },
  [AuditLogEvent.MemberBanRemove]: { name: 'Guild Ban Remove', color: 0x00ff00, emoji: '🔓' },
  [AuditLogEvent.MemberUpdate]: { name: 'Guild Member Update', color: 0xffaa00, emoji: '👤' },
  [AuditLogEvent.MemberRoleUpdate]: { name: 'Guild Member Role Update', color: 0xffaa00, emoji: '🎭' },
  [AuditLogEvent.MemberMove]: { name: 'Guild Member Move', color: 0xffaa00, emoji: '🚪' },
  [AuditLogEvent.MemberDisconnect]: { name: 'Guild Member Disconnect', color: 0xffaa00, emoji: '🔌' },
  [AuditLogEvent.RoleCreate]: { name: 'Role Create', color: 0x00ff00, emoji: '🎭' },
  [AuditLogEvent.RoleUpdate]: { name: 'Role Update', color: 0xffaa00, emoji: '🎭' },
  [AuditLogEvent.RoleDelete]: { name: 'Role Delete', color: 0xa83232, emoji: '🗑️' },
  [AuditLogEvent.GuildUpdate]: { name: 'Guild Update', color: 0xffaa00, emoji: '⚙️' },
  40: { name: 'Integration Create', color: 0x00ff00, emoji: '🔗' },
  41: { name: 'Integration Update', color: 0xffaa00, emoji: '🔗' },
  42: { name: 'Integration Delete', color: 0xa83232, emoji: '🗑️' },
  50: { name: 'Webhook Create', color: 0x00ff00, emoji: '🪝' },
  51: { name: 'Webhook Update', color: 0xffaa00, emoji: '🪝' },
  52: { name: 'Webhook Delete', color: 0xa83232, emoji: '🗑️' },
  60: { name: 'Emoji Create', color: 0x00ff00, emoji: '😀' },
  61: { name: 'Emoji Update', color: 0xffaa00, emoji: '😀' },
  62: { name: 'Emoji Delete', color: 0xa83232, emoji: '🗑️' },
  72: { name: 'Message Delete', color: 0xa83232, emoji: '🗑️' },
  73: { name: 'Message Bulk Delete', color: 0xa83232, emoji: '🗑️' },
  74: { name: 'Message Pin', color: 0xffaa00, emoji: '📌' },
  75: { name: 'Message Unpin', color: 0xffaa00, emoji: '📌' },
  80: { name: 'Sticker Create', color: 0x00ff00, emoji: '🏷️' },
  81: { name: 'Sticker Update', color: 0xffaa00, emoji: '🏷️' },
  82: { name: 'Sticker Delete', color: 0xa83232, emoji: '🗑️' },
  83: { name: 'Scheduled Event Create', color: 0x00ff00, emoji: '📅' },
  84: { name: 'Scheduled Event Update', color: 0xffaa00, emoji: '📅' },
  85: { name: 'Scheduled Event Delete', color: 0xa83232, emoji: '🗑️' },
  86: { name: 'Thread Create', color: 0x00ff00, emoji: '🧵' },
  87: { name: 'Thread Update', color: 0xffaa00, emoji: '🧵' },
  88: { name: 'Thread Delete', color: 0xa83232, emoji: '🗑️' },
  89: { name: 'Application Command Permission Update', color: 0xffaa00, emoji: '⚙️' }
};

const TRACKED_EVENTS = [
  AuditLogEvent.ChannelCreate, AuditLogEvent.ChannelUpdate, AuditLogEvent.ChannelDelete,
  AuditLogEvent.RoleCreate, AuditLogEvent.RoleUpdate, AuditLogEvent.RoleDelete,
  AuditLogEvent.MemberBanAdd, AuditLogEvent.MemberBanRemove
];

function getLogChannel(guild, client) {
  if (!guild || !client) return null;
  return guild.channels.cache.find(c => 
    c.name === 'mod-log' || 
    c.name === 'audit-log' || 
    c.name === 'logs' ||
    c.name === 'modlogs'
  );
}

function formatChannel(channel) {
  if (!channel) return 'Unknown';
  if (channel.type === 0) return `#${channel.name}`;
  if (channel.type === 2) return `🔊 ${channel.name}`;
  if (channel.type === 15) return `📁 ${channel.name}`;
  if (channel.type === 4) return `📂 ${channel.name}`;
  return channel.name;
}

function formatPermissions(perms) {
  if (!perms) return 'None';
  const flags = [];
  for (const [name, value] of Object.entries(perms)) {
    if (value) flags.push(name.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase()));
  }
  return flags.join(', ') || 'None';
}


const DANGEROUS_PERMS = [
  'Administrator',
  'ManageGuild',
  'BanMembers',
  'ManageRoles',
  'KickMembers',
  'ManageWebhooks'
];

function buildEscalationAlertEmbed({ guild, executorTag, targetLabel, permsList, roleName, client }) {
  return new EmbedBuilder()
    .setAuthor({ name: `${guild.name} · Security Alert`, iconURL: guild.iconURL({ size: 64 }) || client.user.displayAvatarURL({ size: 64 }) })
    .setTitle('⚠︎ Privilege Escalation Detected')
    .addFields(
      { name: 'Executor', value: executorTag, inline: true },
      { name: 'Target', value: targetLabel, inline: true },
      { name: 'Role', value: `\`${roleName}\``, inline: true },
      { name: 'Dangerous Permissions Granted', value: `\`${permsList}\``, inline: false }
    )
    .setColor(0xED4245)
    .setFooter({ text: 'Vritra Security' })
    .setTimestamp();
}

async function checkPrivilegeEscalation(entry, guild, client) {
  if (!entry.executor || entry.executor.id === client.user?.id) return;
  const ownerIds = getOwnerIds();
  if (ownerIds.has(entry.executor.id)) return;

  let granted = [];
  let targetLabel = 'Unknown';
  let roleName = 'role';

  if (entry.action === AuditLogEvent.RoleUpdate && entry.changes) {
    const permChange = entry.changes.find(c => c.key === 'permissions');
    if (permChange) {
      const oldBits = new PermissionsBitField(BigInt(permChange.old || 0));
      const newBits = new PermissionsBitField(BigInt(permChange.new || 0));
      granted = DANGEROUS_PERMS.filter(p => !oldBits.has(p) && newBits.has(p));
      targetLabel = entry.target ? `@${entry.target.name}` : 'Role';
      roleName = entry.target?.name || 'role';
    }
  } else if (entry.action === AuditLogEvent.MemberRoleUpdate && entry.changes) {
    const addedChange = entry.changes.find(c => c.key === '$add');
    if (addedChange && Array.isArray(addedChange.new)) {
      const dangerousSet = new Set();
      const roleNames = [];
      for (const rInfo of addedChange.new) {
        const role = guild.roles.cache.get(rInfo.id);
        if (!role) continue;
        roleNames.push(role.name);
        for (const p of DANGEROUS_PERMS) {
          if (role.permissions.has(p)) dangerousSet.add(p);
        }
      }
      granted = [...dangerousSet];
      targetLabel = entry.target ? (entry.target.tag || 'Member') : 'Member';
      roleName = roleNames.join(', ') || 'role';
    }
  }

  if (granted.length === 0) return;

  const executorTag = entry.executor?.tag || 'Unknown';
  const permsList = granted.join(', ');
  const alertEmbed = buildEscalationAlertEmbed({ guild, executorTag, targetLabel, permsList, roleName, client });

  for (const id of ownerIds) {
    const user = await client.users.fetch(id).catch(() => null);
    if (user) {
      await user.send({ embeds: [alertEmbed] }).catch(() => {});
    }
  }

  const logChannel = getLogChannel(guild, client);
  if (logChannel) {
    await logChannel.send({ embeds: [alertEmbed] }).catch(() => {});
  }
}

module.exports = {
  name: 'guildAuditLogEntryCreate',
  buildEscalationAlertEmbed,
  async execute(entry, guild, client) {
    if (!guild || !client) return;
    if (entry.action === AuditLogEvent.RoleUpdate || entry.action === AuditLogEvent.MemberRoleUpdate) {
      await checkPrivilegeEscalation(entry, guild, client).catch(err => console.error('Priv escalation check error:', err));
    }
    if (!TRACKED_EVENTS.includes(entry.action)) return;
    
    const logChannel = getLogChannel(guild, client);
    if (!logChannel) return;
    
    const eventInfo = AUDIT_LOG_EVENTS[entry.action] || { name: 'Unknown', color: 0x2b2d31, emoji: '❓' };
    
    const embed = new EmbedBuilder()
      .setTitle(`${eventInfo.emoji} ${eventInfo.name}`)
      .setColor(eventInfo.color)
      .setTimestamp(entry.createdTimestamp)
      .setFooter({ text: `Executor: ${entry.executor?.tag} (${entry.executor?.id})` });
    
    if (entry.executor) {
      embed.setAuthor({ 
        name: entry.executor.tag, 
        iconURL: entry.executor.displayAvatarURL({ dynamic: true }) 
      });
    }
    
    switch (entry.action) {
      case 10:
      case 11:
      case 12: {
        const channel = entry.target;
        embed.addFields(
          { name: 'Channel', value: formatChannel(channel), inline: true },
          { name: 'Type', value: channel?.type !== undefined ? ['Text', 'DM', 'Voice', 'Group DM', 'Category', 'Announcement', 'Store', 'Forum', 'Media'][channel.type] || 'Unknown' : 'Unknown', inline: true }
        );
        if (entry.action === 11 && entry.changes) {
          const changes = entry.changes.map(c => `${c.key}: ${c.old ?? 'null'} → ${c.new ?? 'null'}`).join('\n');
          embed.addFields({ name: 'Changes', value: changes.slice(0, 1024), inline: false });
        }
        break;
      }
      case AuditLogEvent.RoleCreate:
      case AuditLogEvent.RoleUpdate:
      case AuditLogEvent.RoleDelete: {
        const role = entry.target;
        embed.addFields(
          { name: 'Role', value: role ? `@${role.name}` : 'Unknown', inline: true },
          { name: 'Color', value: role?.hexColor || 'Unknown', inline: true },
          { name: 'Hoisted', value: role?.hoist ? 'Yes' : 'No', inline: true },
          { name: 'Mentionable', value: role?.mentionable ? 'Yes' : 'No', inline: true }
        );
        if (entry.action === AuditLogEvent.RoleUpdate && entry.changes) {
          const changes = entry.changes.map(c => `${c.key}: ${c.old ?? 'null'} → ${c.new ?? 'null'}`).join('\n');
          embed.addFields({ name: 'Changes', value: changes.slice(0, 1024), inline: false });
        }
        break;
      }
      case AuditLogEvent.MemberBanAdd:
      case AuditLogEvent.MemberBanRemove: {
        const user = entry.target;
        embed.addFields(
          { name: 'User', value: user ? `${user.tag} (${user.id})` : 'Unknown', inline: true }
        );
        if (entry.reason) {
          embed.addFields({ name: 'Reason', value: entry.reason, inline: false });
        }
        break;
      }
    }
    
    await logChannel.send({ embeds: [embed] }).catch(() => {});
  }
};