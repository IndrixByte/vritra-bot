const antiNukeService = require('../services/antiNukeService.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { isOwner } = require('../utils/checkPerms.js');
const { EmbedBuilder } = require('discord.js');
const { resolveUser } = require('../utils/resolve.js');

module.exports = {
  name: 'antinuke',
  aliases: ['an'],
  description: 'Configure and toggle antinuke protection',
  usage: 'an <on|off|status|limit <count> [sec]|action <strip|kick|ban>|wl @user|unwl @user|log #channel>',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!message.member.permissions.has('Administrator') && message.author.id !== message.guild.ownerId && !isOwner(message.author.id)) {
      return sendError(message, 'Access Denied', 'You need Administrator permission or be the server owner.');
    }

    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'status') {
      const cfg = antiNukeService.getStatus(message.guild.id);
      const logText = cfg.modLogChannel ? `<#${cfg.modLogChannel}>` : 'Auto (`mod-log`)';
      const whitelistText = cfg.whitelist.length > 0
        ? cfg.whitelist.map(id => `<@${id}>`).join(', ')
        : 'None';

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setTitle('⛫ AntiNuke Status')
        .setColor(cfg.enabled ? COLORS.blurple : COLORS.darkGray)
        .addFields(
          { name: 'Status', value: cfg.enabled ? '✓ Enabled' : '✗ Disabled', inline: true },
          { name: 'Limit', value: `${cfg.threshold} actions / ${cfg.window / 1000}s`, inline: true },
          { name: 'Punishment', value: cfg.action, inline: true },
          { name: 'Log Channel', value: logText, inline: true },
          { name: 'Whitelist', value: whitelistText, inline: false }
        )
        .setFooter({ text: 'Quick commands: \'an on | \'an off | \'an limit 3 10 | \'an action strip|kick|ban | \'an wl @user' });
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'on' || sub === 'enable') {
      antiNukeService.setEnabled(message.guild.id, true);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✓ **AntiNuke Enabled**\n> Mass destructive actions are now monitored.')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'off' || sub === 'disable') {
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✓ **AntiNuke Disabled**\n> AntiNuke protection is turned off.')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'limit' || sub === 'threshold') {
      const count = parseInt(args[1], 10);
      const seconds = args[2] ? parseInt(args[2], 10) : null;
      if (isNaN(count) || count < 1 || count > 15) {
        return sendError(message, 'Invalid Limit', 'Usage: `\'an limit <1-15> [5-60s]` (e.g. `\'an limit 3 10`).');
      }
      if (seconds !== null && (isNaN(seconds) || seconds < 5 || seconds > 60)) {
        return sendError(message, 'Invalid Window', 'Time window must be between 5 and 60 seconds.');
      }

      const cfg = antiNukeService.getGuildConfig(message.guild.id);
      cfg.threshold = count;
      if (seconds !== null) cfg.window = seconds * 1000;
      antiNukeService.setGuildConfig(message.guild.id, cfg);

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **AntiNuke Limit Updated**\n> Triggers at **${cfg.threshold}** actions within **${cfg.window / 1000}s**.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'window') {
      const seconds = parseInt(args[1], 10);
      if (isNaN(seconds) || seconds < 5 || seconds > 60) {
        return sendError(message, 'Invalid Window', 'Usage: `\'an window <5-60>` (in seconds).');
      }
      const cfg = antiNukeService.getGuildConfig(message.guild.id);
      cfg.window = seconds * 1000;
      antiNukeService.setGuildConfig(message.guild.id, cfg);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Window Updated**\n> Set to **${seconds}s**.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'action' || sub === 'punish') {
      const action = args[1]?.toLowerCase();
      if (!['strip', 'kick', 'ban'].includes(action)) {
        return sendError(message, 'Invalid Action', 'Usage: `\'an action <strip|kick|ban>`');
      }
      antiNukeService.setAction(message.guild.id, action);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Punishment Updated**\n> AntiNuke action set to **${action}**.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'wl' || sub === 'whitelist') {
      if (args[1]?.toLowerCase() === 'list') {
        const list = antiNukeService.getWhitelist(message.guild.id);
        const embed = brandEmbed(new EmbedBuilder(), client)
          .setDescription(`> **AntiNuke Whitelist**\n> ${list.length ? list.map(id => `<@${id}>`).join(', ') : 'None'}`)
          .setColor(COLORS.blurple);
        return message.reply({ embeds: [embed] }).catch(() => {});
      }

      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) {
        return sendError(message, 'Invalid Usage', 'Usage: `\'an wl @user` or `\'an wl list`');
      }
      if (target.id === message.guild.ownerId) {
        return sendError(message, 'Already Immune', 'The server owner is already immune to antinuke.');
      }

      antiNukeService.addToWhitelist(message.guild.id, target.id);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Whitelisted**\n> Added ${target.tag} to the antinuke whitelist.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'unwl' || sub === 'unwhitelist' || sub === 'remove') {
      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) {
        return sendError(message, 'Invalid Usage', 'Usage: `\'an unwl @user`');
      }

      antiNukeService.removeFromWhitelist(message.guild.id, target.id);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Removed from Whitelist**\n> Removed ${target.tag} from the antinuke whitelist.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (sub === 'log' || sub === 'modlog') {
      const channel = message.mentions.channels.first() || message.guild.channels.cache.get(args[1]);
      if (!channel) {
        return sendError(message, 'Invalid Usage', 'Usage: `\'an log #channel`');
      }
      antiNukeService.setModLogChannel(message.guild.id, channel.id);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Log Channel Updated**\n> AntiNuke logs will be sent to ${channel}.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    return sendError(
      message,
      'Invalid Subcommand',
      'Use `\'an <on|off|status|limit <count> [sec]|action <strip|kick|ban>|wl @user|unwl @user|log #channel>`'
    );
  }
};
