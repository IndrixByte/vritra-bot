const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveMember, resolveRole } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

function parseDuration(str) {
  if (!str) return null;
  const match = str.match(/^(\d+)([smhd])$/i);
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * multipliers[unit];
}

module.exports = {
  name: 'fakemod',
  aliases: ['tempmod'],
  description: 'Give temporary moderation permissions',
  usage: 'fakemod <add|remove|list> [@user|id] [@role|name|id] [duration]',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'Administrator')) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission.');
    }

    const subcommand = args[0]?.toLowerCase();
    if (!subcommand || !['add', 'remove', 'list'].includes(subcommand)) {
      return sendError(
        message,
        'Invalid Usage',
        'Usage: `fakemod add <@user|id> <@role|name|id> <duration>`, `fakemod remove <@user|id> <@role|name|id>`, `fakemod list`'
      );
    }

    const tempRoles = readJSON('./data/temp_roles.json', {});
    const guildRoles = tempRoles[message.guild.id] || [];

    if (subcommand === 'list') {
      if (guildRoles.length === 0) {
        return message.reply({
          embeds: [brandEmbed(new EmbedBuilder().setDescription('> No temporary roles.').setColor(COLORS.blurple), client)]
        }).catch(() => {});
      }
      const list = guildRoles.map(r => {
        const u = client.users.cache.get(r.userId);
        const ro = message.guild.roles.cache.get(r.roleId);
        const expires = r.expiresAt ? `<t:${Math.floor(r.expiresAt / 1000)}:R>` : 'Permanent';
        return `• ${u?.tag || `<@${r.userId}>`} — ${ro?.name || r.roleId} (${expires})`;
      }).join('\n');
      return message.reply({
        embeds: [brandEmbed(new EmbedBuilder().setDescription(`> **Temporary Roles:**\n${list.slice(0, 3900)}`).setColor(COLORS.blurple), client)]
      }).catch(() => {});
    }

    const user = await resolveMember(message.guild, args[1]);
    const role = await resolveRole(message.guild, args.slice(2).join(' '));
    const duration = args[args.length - 1];

    if (!user || !role) {
      return sendError(message, 'Invalid Usage', 'Usage: `fakemod add <@user|id> <@role|name|id> [duration]` or `fakemod remove <@user|id> <@role|name|id>`');
    }

    if (role.managed || role.id === message.guild.id) {
      return sendError(message, 'Invalid Role', 'Cannot assign managed or `@everyone` roles.');
    }

    const botHighest = message.guild.members.me?.roles.highest.position ?? 0;
    if (role.position >= botHighest) {
      return sendError(message, 'Hierarchy Error', 'That role is higher than or equal to my highest role.');
    }

    const member = await message.guild.members.fetch(user.id).catch(() => null);
    if (!member) {
      return sendError(message, 'Action Failed', 'User not in this server.');
    }

    if (subcommand === 'add') {
      let expiresAt = null;
      if (duration) {
        const ms = parseDuration(duration);
        if (!ms) {
          return sendError(message, 'Invalid Duration', 'Use a duration like `10m`, `2h`, or `1d`.');
        }
        expiresAt = Date.now() + ms;
      }

      try {
        await member.roles.add(role, `Fakemod by ${message.author.tag}`);
      } catch (error) {
        console.error('Fakemod add error:', error);
        return sendError(message, 'Action Failed', 'Failed to add role.');
      }

      const existingIdx = guildRoles.findIndex(r => r.userId === user.id && r.roleId === role.id);
      const entry = {
        userId: user.id,
        roleId: role.id,
        expiresAt,
        addedBy: message.author.id,
        addedAt: Date.now()
      };
      if (existingIdx !== -1) guildRoles[existingIdx] = entry;
      else guildRoles.push(entry);

      tempRoles[message.guild.id] = guildRoles;
      writeJSON('./data/temp_roles.json', tempRoles);

      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Role Added**\n> Gave **${role.name}** to ${user.tag}${expiresAt ? ` until <t:${Math.floor(expiresAt / 1000)}:R>` : ' permanently'}.`)
        .setColor(COLORS.blurple)
        .setThumbnail(user.displayAvatarURL({ dynamic: true, size: 64 }));
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'remove') {
      const index = guildRoles.findIndex(r => r.userId === user.id && r.roleId === role.id);
      if (index === -1) {
        return sendError(message, 'Not Found', 'That temporary role assignment was not found.');
      }

      try {
        if (member.roles.cache.has(role.id)) {
          await member.roles.remove(role, `Fakemod removed by ${message.author.tag}`);
        }
      } catch (error) {
        console.error('Fakemod remove error:', error);
        return sendError(message, 'Action Failed', 'Failed to remove role.');
      }

      guildRoles.splice(index, 1);
      tempRoles[message.guild.id] = guildRoles;
      writeJSON('./data/temp_roles.json', tempRoles);

      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Role Removed**\n> Removed **${role.name}** from ${user.tag}.`)
        .setColor(COLORS.blurple)
        .setThumbnail(user.displayAvatarURL({ dynamic: true, size: 64 }));
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }
  }
};