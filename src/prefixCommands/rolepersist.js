const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendAction, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');
const rolePersistService = require('../services/rolePersistService.js');

const DARK_PILL = 0x2B2D31;
const BLURPLE = 0x5865F2;

module.exports = {
  name: 'rolepersist',
  aliases: ['rp'],
  description: 'Save and restore member roles on rejoin',
  permissions: 'ManageRoles',
  async execute(message, args, client) {
    if (!message.guild) {
      return sendError(message, 'Guild Only', 'This command can only be used in a server.');
    }

    if (!hasPermission(message, 'ManageRoles')) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles permission to use this command.');
    }

    // messageCreate passes the command name at args[0]; strip it before parsing subcommands.
    if (args[0] && /^(rolepersist|rp)$/i.test(args[0])) args.shift();

    const sub = args[0]?.toLowerCase();
    const guildId = message.guild.id;

    if (sub === 'on') {
      rolePersistService.saveGuildConfig(guildId, { enabled: true });
      return sendAction(message, 'Role persist **enabled** for this server.', '✅');
    }

    if (sub === 'off') {
      rolePersistService.saveGuildConfig(guildId, { enabled: false });
      return sendAction(message, 'Role persist **disabled** for this server.', '✅');
    }

    if (sub === 'safemode') {
      const mode = args[1]?.toLowerCase();
      if (mode === 'on' || mode === 'enable' || mode === 'true') {
        rolePersistService.saveGuildConfig(guildId, { safeMode: true });
        return sendAction(message, 'Safe mode **enabled** — dangerous permissions will be stripped on restore.', '✅');
      } else if (mode === 'off' || mode === 'disable' || mode === 'false') {
        rolePersistService.saveGuildConfig(guildId, { safeMode: false });
        return sendAction(message, 'Safe mode **disabled** — all non-managed roles will be restored.', '✅');
      } else {
        const cfg = rolePersistService.getGuildConfig(guildId);
        return sendAction(message, `Safe mode is currently **${cfg.safeMode ? 'enabled' : 'disabled'}**.\nUsage: \`rolepersist safemode <on|off>\``, 'ℹ️');
      }
    }

    if (sub === 'show') {
      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) return sendError(message, 'Invalid Usage', 'Usage: `rolepersist show <@user|name|id>`');
      const saved = rolePersistService.getSavedRoles(guildId, target.id);
      if (!saved || !saved.roleIds?.length) {
        return sendError(message, 'No Saved Roles', `No persisted roles found for **${target.tag}**.`);
      }
      const roles = saved.roleIds
        .map(id => message.guild.roles.cache.get(id))
        .filter(Boolean)
        .map(r => `<@&${r.id}> (\`${r.name}\`)`)
        .slice(0, 20)
        .join('\n');
      const savedAt = new Date(saved.savedAt).toLocaleString();
      const embed = brandEmbed(new EmbedBuilder()
        .setTitle(`Persisted Roles — ${target.tag}`)
        .setColor(DARK_PILL)
        .addFields(
          { name: 'User', value: `<@${target.id}>`, inline: true },
          { name: 'Roles', value: roles || '*None*', inline: false },
          { name: 'Saved At', value: savedAt, inline: true }
        )
        .setTimestamp(), client);
      return message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
    }

    if (sub === 'clear') {
      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) return sendError(message, 'Invalid Usage', 'Usage: `rolepersist clear <@user|name|id>`');
      const cleared = rolePersistService.clearSavedRoles(guildId, target.id);
      if (cleared) {
        return sendAction(message, `Cleared persisted roles for **${target.tag}**.`, '✅');
      } else {
        return sendError(message, 'Nothing to Clear', `No persisted roles found for **${target.tag}**.`);
      }
    }

    // Default: status
    const cfg = rolePersistService.getGuildConfig(guildId);
    const tracked = rolePersistService.getTrackedCount(guildId);
    const embed = brandEmbed(new EmbedBuilder()
      .setTitle('Role Persist Status')
      .setColor(cfg.enabled ? BLURPLE : DARK_PILL)
      .addFields(
        { name: 'Enabled', value: cfg.enabled ? '✅ Yes' : '❌ No', inline: true },
        { name: 'Safe Mode', value: cfg.safeMode ? '✅ On' : '❌ Off', inline: true },
        { name: 'Max Age', value: `${cfg.maxAgeDays} day(s)`, inline: true },
        { name: 'Tracked Users', value: `\`${tracked}\``, inline: true }
      )
      .setTimestamp(), client);
    return message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
  }
};