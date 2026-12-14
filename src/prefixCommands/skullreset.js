const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');
const { sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');

const BLURPLE = 0x5865f2;

const SKULL_DATA_PATH = './data/skulls.json';

module.exports = {
  name: 'skullreset',
  aliases: ['skullclear'],
  description: 'Reset skull data for a user or the entire server',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Server permission.');
    }

    const subcommand = args[0]?.toLowerCase();
    const data = readJSON(SKULL_DATA_PATH, {});
    const guildData = data[message.guild.id] || { users: {} };

    if (subcommand === 'user') {
      const target = await resolveUser(client, message.guild, args.slice(1).join(' '));
      if (!target) {
        return sendError(message, 'Invalid Usage', 'Usage: `skullreset user @user`');
      }

      if (!guildData.users[target.id]) {
        return sendError(message, 'No Data', 'That user has no skull data.');
      }

      delete guildData.users[target.id];
      data[message.guild.id] = guildData;
      writeJSON(SKULL_DATA_PATH, data);

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Skull Data Reset**\n> Reset skull data for ${target.tag}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'all' || subcommand === 'server') {
      delete data[message.guild.id];
      writeJSON(SKULL_DATA_PATH, data);

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✓ **All Skull Data Reset**\n> Cleared all skull data for this server.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription('> **Subcommands:** user @user, all/server')
      .setColor(BLURPLE);
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};
