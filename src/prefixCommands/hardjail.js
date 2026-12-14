const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, sendUsage, brandEmbed } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

const JAILS_PATH = './data/jails.json';
const JAIL_CONFIG_PATH = './data/jail_config.json';

function parseDurationMs(token) {
  if (!token || !/^\d+[smhd]$/i.test(token)) return null;
  const num = parseInt(token.slice(0, -1), 10);
  const unit = token.slice(-1).toLowerCase();
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
  if (!num || !mult) return null;
  return Math.min(num * mult, 30 * 86400000);
}

module.exports = {
  name: 'hardjail',
  aliases: ['hjail'],
  description: 'Hard jail a user (only Administrators can unjail; supports optional duration)',
  usage: 'hardjail <@user|id> [duration] [reason]',
  permissions: ['ManageRoles'],
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageRoles')) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles permission to use this command.');
    }

    const targetMember = await resolveMember(message.guild, args[0]);
    if (!targetMember) return sendUsage(message, 'hardjail <user> [duration] [reason]', 'hardjail @user 1h rule violation');

    if (targetMember.id === message.author.id) {
      return sendError(message, 'Action Failed', 'You cannot jail yourself.');
    }

    if (targetMember.permissions.has('Administrator')) {
      return sendError(message, 'Action Failed', 'Cannot jail an administrator.');
    }

    if (!targetMember.manageable) {
      return sendError(message, 'Action Failed', 'I cannot manage that user (higher role hierarchy).');
    }

    const config = readJSON(JAIL_CONFIG_PATH, {});
    const guildConfig = config[message.guild.id];
    const jailRoleId = guildConfig?.jailRole || guildConfig?.roleId;

    let jailRole = jailRoleId ? message.guild.roles.cache.get(jailRoleId) : null;
    if (!jailRole) {
      jailRole = message.guild.roles.cache.find(r => r.name.toLowerCase() === 'jailed');
    }

    if (!jailRole) {
      try {
        jailRole = await message.guild.roles.create({
          name: 'Jailed',
          color: 0x555555,
          permissions: [],
          reason: 'Auto-created jail role'
        });

        for (const [, channel] of message.guild.channels.cache) {
          if (channel.isTextBased() || channel.isVoiceBased()) {
            await channel.permissionOverwrites.edit(jailRole, {
              ViewChannel: false,
              SendMessages: false,
              Connect: false
            }).catch(() => {});
          }
        }
      } catch (error) {
        console.error('Failed to create jail role:', error);
        return sendError(message, 'Action Failed', 'Failed to create or find jail role.');
      }
    }

    const durationMs = parseDurationMs(args[1]);
    const reason = (durationMs ? args.slice(2) : args.slice(1)).join(' ') || 'No reason provided';
    const expiresAt = durationMs ? Date.now() + durationMs : null;

    const currentRoles = targetMember.roles.cache
      .filter(r => r.id !== message.guild.id && !r.managed)
      .map(r => r.id);

    const managedRoles = targetMember.roles.cache
      .filter(r => r.managed)
      .map(r => r.id);

    const data = readJSON(JAILS_PATH, {});
    if (!data[message.guild.id]) data[message.guild.id] = {};

    data[message.guild.id][targetMember.id] = {
      roles: currentRoles,
      jailedAt: Date.now(),
      jailedBy: message.author.id,
      reason,
      hard: true,
      expiresAt
    };
    writeJSON(JAILS_PATH, data);

    try {
      await targetMember.roles.set(
        [...new Set([...managedRoles, jailRole.id])],
        `Hardjailed by ${message.author.tag}: ${reason}`
      );
    } catch (error) {
      console.error('Hardjail error:', error);
      return sendError(message, 'Action Failed', 'Failed to apply jail role.');
    }

    const embed = brandEmbed(new EmbedBuilder(), client)
      .setTitle('⛫ Hard Jail Applied')
      .setColor(COLORS.deepRed)
      .addFields(
        { name: 'User', value: `<@${targetMember.id}> (${targetMember.id})`, inline: true },
        { name: 'Jailed by', value: `${message.author.tag}`, inline: true },
        { name: 'Lock', value: 'Administrator-only unjail', inline: true },
        { name: 'Reason', value: reason, inline: false },
        { name: 'Previous Roles Saved', value: `${currentRoles.length} roles`, inline: true }
      );
    if (expiresAt) {
      embed.addFields({ name: 'Expires', value: `<t:${Math.floor(expiresAt / 1000)}:R>`, inline: true });
    }

    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};