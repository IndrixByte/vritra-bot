const fs = require('fs');
const path = require('path');
const { EmbedBuilder, PermissionFlagsBits, OverwriteType } = require('discord.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { resolveMember } = require('../utils/resolve.js');

const DARK_GRAY = 0x2b2d31;
const ERROR_COLOR = 0xed4245;
const SNAPSHOT_PATH = path.resolve(__dirname, '..', '..', 'data', 'hidden_channels.json');

function readSnapshots() {
  try {
    if (!fs.existsSync(SNAPSHOT_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSnapshots(data) {
  try {
    fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
    fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn('[HIDE] Failed to save snapshot:', err.message);
  }
}

async function resolveRole(guild, query) {
  const q = String(query || '').trim();
  if (!q) return null;
  const idMatch = q.match(/^<@&(\d+)>$|^(\d{17,20})$/);
  if (idMatch) {
    const id = idMatch[1] || idMatch[2];
    return guild.roles.cache.get(id) || (await guild.roles.fetch(id).catch(() => null));
  }
  const lower = q.toLowerCase();
  const roles = [...guild.roles.cache.values()].filter((r) => r && r.id !== guild.id && r.name !== '@everyone');
  return (
    roles.find((r) => r.name.toLowerCase() === lower) ||
    roles.find((r) => r.name.toLowerCase().startsWith(lower)) ||
    roles.find((r) => r.name.toLowerCase().includes(lower)) ||
    null
  );
}

function replyEmbed(message, description, color = DARK_GRAY) {
  const embed = new EmbedBuilder().setColor(color).setDescription(description);
  return message
    .reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } })
    .catch(() => {});
}

module.exports = {
  name: 'hide',
  aliases: ['unhide'],
  description: 'Hide or unhide a channel for everyone, a specific user, or a specific role',
  permissions: 'ManageChannels',
  async execute(message, args) {
    if (!message.guild) return;

    const invoked = (message.content.slice(1).trim().split(/\s+/)[0] || 'hide').toLowerCase();
    const isUnhide = invoked === 'unhide';

    if (!hasPermission(message, 'ManageChannels')) {
      return replyEmbed(message, '✗ You need **Manage Channels** permission.', ERROR_COLOR);
    }

    const cleanArgs = [...args];
    if (cleanArgs[0] && ['hide', 'unhide'].includes(cleanArgs[0].toLowerCase())) {
      cleanArgs.shift();
    }

    const mentionedChannel = message.mentions.channels.first();
    const channel = mentionedChannel || message.channel;
    const restArgs = mentionedChannel
      ? cleanArgs.filter((a) => !a.includes(mentionedChannel.id))
      : cleanArgs;

    // Resolve optional target: 'hide user <target>, 'hide role <target>, 'hide @user, 'hide @role, etc.
    const firstLower = restArgs[0]?.toLowerCase();
    let targetType = null; // 'user' | 'role' | null
    let targetQuery = restArgs.join(' ').trim();

    if (firstLower === 'user' || firstLower === 'member') {
      targetType = 'user';
      targetQuery = restArgs.slice(1).join(' ').trim();
    } else if (firstLower === 'role') {
      targetType = 'role';
      targetQuery = restArgs.slice(1).join(' ').trim();
    }

    if (targetQuery || targetType) {
      let targetRole = null;
      let targetMember = null;

      if (targetType === 'role') {
        targetRole = message.mentions.roles.first() || (await resolveRole(message.guild, targetQuery));
        if (!targetRole) {
          return replyEmbed(message, `✗ Could not find role \`${targetQuery || 'unknown'}\`.`, ERROR_COLOR);
        }
      } else if (targetType === 'user') {
        targetMember =
          message.mentions.members.first() ||
          (await resolveMember(message.guild, targetQuery).catch(() => null));
        if (!targetMember) {
          return replyEmbed(message, `✗ Could not find user \`${targetQuery || 'unknown'}\`.`, ERROR_COLOR);
        }
      } else {
        // Auto-detect @role, @user, ID, or name
        if (message.mentions.roles.first() || /^<@&\d+>$/.test(targetQuery)) {
          targetRole = message.mentions.roles.first() || (await resolveRole(message.guild, targetQuery));
        } else if (message.mentions.members.first() || /^<@!?\d+>$/.test(targetQuery)) {
          targetMember =
            message.mentions.members.first() ||
            (await resolveMember(message.guild, targetQuery).catch(() => null));
        } else {
          targetMember = await resolveMember(message.guild, targetQuery).catch(() => null);
          if (!targetMember) {
            targetRole = await resolveRole(message.guild, targetQuery);
          }
        }

        if (!targetMember && !targetRole) {
          return replyEmbed(message, `✗ Could not find user or role \`${targetQuery}\`.`, ERROR_COLOR);
        }
      }

      const targetId = targetMember ? targetMember.id : targetRole.id;
      const targetMention = targetMember ? `<@${targetId}>` : `<@&${targetId}>`;

      try {
        if (isUnhide) {
          const evOw = channel.permissionOverwrites.cache.get(message.guild.id);
          const channelIsHidden = Boolean(evOw?.deny.has(PermissionFlagsBits.ViewChannel));
          await channel.permissionOverwrites.edit(
            targetId,
            { ViewChannel: channelIsHidden ? true : null },
            { reason: `Unhidden for ${targetId} by ${message.author.tag}` }
          );
          return replyEmbed(message, `✓ ${channel} is now visible to ${targetMention}.`);
        }

        await channel.permissionOverwrites.edit(
          targetId,
          { ViewChannel: false },
          { reason: `Hidden from ${targetId} by ${message.author.tag}` }
        );
        return replyEmbed(message, `✓ ${channel} is now hidden from ${targetMention}.`);
      } catch (error) {
        console.error('Hide target error:', error);
        return replyEmbed(message, `✗ Failed to update permissions for ${targetMention}.`, ERROR_COLOR);
      }
    }

    // Channel-wide hide / unhide
    const snapshots = readSnapshots();

    if (isUnhide) {
      try {
        const saved = snapshots[channel.id];
        if (saved) {
          const evState =
            saved.everyone === 'allow' ? true : saved.everyone === 'deny' ? false : null;
          await channel.permissionOverwrites.edit(
            message.guild.id,
            { ViewChannel: evState },
            { reason: `Unhidden by ${message.author.tag}` }
          );

          for (const roleId of saved.allowedRoles || []) {
            if (!message.guild.roles.cache.has(roleId)) continue;
            await channel.permissionOverwrites
              .edit(roleId, { ViewChannel: true }, { reason: `Unhidden by ${message.author.tag}` })
              .catch(() => {});
          }

          delete snapshots[channel.id];
          writeSnapshots(snapshots);
        } else {
          await channel.permissionOverwrites.edit(
            message.guild.id,
            { ViewChannel: null },
            { reason: `Unhidden by ${message.author.tag}` }
          );
        }

        return replyEmbed(message, `✓ ${channel} is now visible.`);
      } catch (error) {
        console.error('Unhide error:', error);
        return replyEmbed(message, '✗ Failed to unhide channel.', ERROR_COLOR);
      }
    }

    try {
      if (!snapshots[channel.id]) {
        const evOverwrite = channel.permissionOverwrites.cache.get(message.guild.id);
        let evState = null;
        if (evOverwrite?.allow.has(PermissionFlagsBits.ViewChannel)) evState = 'allow';
        else if (evOverwrite?.deny.has(PermissionFlagsBits.ViewChannel)) evState = 'deny';

        const allowedRoles = [];
        for (const ow of channel.permissionOverwrites.cache.values()) {
          if (ow.id === message.guild.id) continue;
          if (ow.type !== OverwriteType.Role) continue;
          if (!ow.allow.has(PermissionFlagsBits.ViewChannel)) continue;

          const role = message.guild.roles.cache.get(ow.id);
          if (!role) continue;
          if (role.permissions.has(PermissionFlagsBits.Administrator)) continue;
          if (role.managed && message.guild.members.me?.roles.cache.has(role.id)) continue;

          allowedRoles.push(ow.id);
        }

        snapshots[channel.id] = { everyone: evState, allowedRoles };
        writeSnapshots(snapshots);
      }

      await channel.permissionOverwrites.edit(
        message.guild.id,
        { ViewChannel: false },
        { reason: `Hidden by ${message.author.tag}` }
      );

      for (const roleId of snapshots[channel.id]?.allowedRoles || []) {
        await channel.permissionOverwrites
          .edit(roleId, { ViewChannel: null }, { reason: `Hidden by ${message.author.tag}` })
          .catch(() => {});
      }

      return replyEmbed(message, `✓ ${channel} is now hidden.`);
    } catch (error) {
      console.error('Hide error:', error);
      return replyEmbed(message, '✗ Failed to hide channel.', ERROR_COLOR);
    }
  },
};