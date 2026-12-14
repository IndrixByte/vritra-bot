const { hasPermission } = require('../utils/checkPerms.js');
const filterService = require('../services/filterService.js');
const { resolveRole, resolveMember, resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');
const { sendError, sendAction, brandEmbed } = require('../utils/ui.js');

const FILTER_COLOR = 0x2B2D31;
const DEFAULT_TIMEOUT_MS = 60000;

function parseDurationMs(str) {
  const match = String(str).match(/^(\d+)([smhd])$/);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return value * multipliers[unit];
}

function splitTerms(input) {
  return String(input).split(',').map(s => s.trim()).filter(Boolean);
}

function formatTerms(list) {
  return list.length ? list.map(t => `\`${t}\``).join(', ') : 'None';
}

function formatRoles(guild, roleIds) {
  if (!roleIds.length) return 'None';
  return roleIds.map(id => {
    const role = guild.roles.cache.get(id);
    return role ? `${role.name} (<@&${id}>)` : `\`${id}\``;
  }).join(', ');
}

function formatUserRules(userRules) {
  if (!userRules || Object.keys(userRules).length === 0) return 'None';
  return Object.entries(userRules)
    .map(([userId, phrases]) => `<@${userId}>: ${formatTerms(phrases)}`)
    .join('\n');
}

module.exports = {
  name: 'filter',
  aliases: [],
  description: 'Manage the smart word and phrase filter',
  permissions: 'ManageMessages',
  async execute(message, args, client) {
    if (!message.guild) {
      return sendError(message, 'Guild Only', 'This command can only be used in a server.');
    }
    if (!hasPermission(message, 'ManageMessages')) {
      return sendError(message, 'Missing Permission', 'You need Manage Messages permission to use the filter.');
    }

    if (args[0] && args[0].toLowerCase() === 'filter') args = args.slice(1);

    const KNOWN_SUBCOMMANDS = ['add', 'remove', 'list', 'bypass', 'action', 'user'];
let subcommand = (args[0] || 'list').toLowerCase();
if (args[0] && !KNOWN_SUBCOMMANDS.includes(subcommand)) {
  const resolved = await resolveMember(message.guild, args[0]) || await resolveUser(client, message.guild, args[0]);
  if (resolved) {
    args.unshift('user');
    subcommand = 'user';
  }
}
    const guildId = message.guild.id;

    switch (subcommand) {
      case 'add': {
        const terms = splitTerms(args.slice(1).join(' '));
        if (!terms.length) {
          return sendError(message, 'Invalid Usage', 'Usage: `filter add <word1, word2, ...>`');
        }
        let added = 0;
        for (const term of terms) {
          if (filterService.addFilterWord(guildId, term)) added++;
        }
        return sendAction(message, `**Filtered ${added} word(s)/phrase(s)**`);
      }

      case 'remove': {
        const terms = splitTerms(args.slice(1).join(' '));
        if (!terms.length) {
          return sendError(message, 'Invalid Usage', 'Usage: `filter remove <word1, word2, ...>`');
        }
        let removed = 0;
        for (const term of terms) {
          removed += filterService.removeFilterWord(guildId, term);
        }
        return sendAction(message, `**Removed ${removed} word(s)/phrase(s)**`);
      }

      case 'list': {
        const filter = filterService.getGuildFilter(guildId);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setTitle('◈ Filter Configuration')
          .setColor(FILTER_COLOR)
          .addFields(
            { name: 'Filtered Words', value: formatTerms(filter.words), inline: false },
            { name: 'Action', value: `${filter.action}${filter.action === 'timeout' ? ` \u2022 ${(filter.timeoutMs / 60000).toFixed(0)}m` : ''}`, inline: true },
            { name: 'Bypass Roles', value: formatRoles(message.guild, filter.bypassRoles), inline: true },
            { name: 'Per-User Rules', value: formatUserRules(filter.userRules), inline: false }
          );
        return message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
      }

      case 'bypass': {
        const role = await resolveRole(message.guild, args.slice(1).join(' '));
        if (!role) {
          return sendError(message, 'Invalid Role', 'Usage: `filter bypass <@role|roleName|roleId>`');
        }
        const result = filterService.toggleBypassRole(guildId, role.id);
        return sendAction(message, `**Bypass Role ${result.action === 'added' ? 'Added' : 'Removed'}:** ${role.name}`);
      }

      case 'action': {
        const mode = (args[1] || '').toLowerCase();
        if (mode !== 'delete' && mode !== 'timeout') {
          return sendError(message, 'Invalid Usage', 'Usage: `filter action <delete|timeout [duration]>`');
        }
        let timeoutMs = filterService.getGuildFilter(guildId).timeoutMs;
        if (mode === 'timeout') {
          const parsed = args[2] ? parseDurationMs(args[2]) : null;
          if (args[2] && !parsed) {
            return sendError(message, 'Invalid Duration', 'Use a duration like `10s`, `1m`, or `1h`.');
          }
          timeoutMs = parsed || DEFAULT_TIMEOUT_MS;
        }
        filterService.setFilterAction(guildId, mode);
        if (mode === 'timeout') filterService.setFilterTimeout(guildId, timeoutMs);
        return sendAction(message, `**Filter Action:** ${mode}${mode === 'timeout' ? ` \u2022 ${(timeoutMs / 60000).toFixed(0)}m` : ''}`);
      }

      case 'user': {
        const targetInput = args[1];
        const action = (args[2] || '').toLowerCase();
        if (!targetInput || !action) {
          return sendError(message, 'Invalid Usage', 'Usage: `filter user <@user|username|id> <add|remove|list> [phrase]`');
        }

        const target = await resolveMember(message.guild, targetInput) || await resolveUser(client, message.guild, targetInput);
        if (!target) {
          return sendError(message, 'Invalid User', 'User not found.');
        }
        const userId = target.id;

        if (action === 'list') {
          const rules = filterService.getUserRules(guildId, userId);
          const embed = brandEmbed(new EmbedBuilder(), client)
            .setColor(FILTER_COLOR)
            .setDescription(`**Per-User Filter Rules for <@${userId}>**\n${formatTerms(rules)}`);
          return message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
        }

        const phrase = args.slice(3).join(' ');
        if (!phrase) {
          return sendError(message, 'Invalid Usage', 'Usage: `filter user <@user|username|id> <add|remove|list> [phrase]`');
        }

        if (action === 'add') {
          const added = filterService.addUserRule(guildId, userId, phrase);
          return sendAction(message, added ? `**Added phrase filter for <@${userId}>**` : `**That phrase is already filtered for <@${userId}>**`);
        }

        if (action === 'remove' || action === 'delete' || action === 'rm') {
          const removed = filterService.removeUserRule(guildId, userId, phrase);
          return sendAction(message, removed ? `**Removed phrase filter for <@${userId}>**` : `**That phrase was not filtered for <@${userId}>**`);
        }

        return sendError(message, 'Invalid Usage', 'Usage: `filter user <@user|username|id> <add|remove|list> [phrase]`');
      }

      default: {
        return sendError(message, 'Invalid Usage', 'Usage: `filter <add|remove|list|bypass <@role>|action <delete|timeout [duration]>|user <@user> <add|remove|list> [phrase]>`');
      }
    }
  }
};
