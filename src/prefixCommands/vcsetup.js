const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { isOwner } = require('../utils/checkPerms.js');
const { sendError, brandEmbed } = require('../utils/ui.js');
const { resolveRole } = require('../utils/resolve.js');

const BLURPLE = 0x5865f2;
const VC_CONFIG_PATH = './data/vc_config.json';

module.exports = {
  name: 'vcsetup',
  aliases: [],
  description: 'Set or view the VC Ban role for voice moderation',
  usage: 'vcsetup [@role]',
  async execute(message, args, client) {
    if (!message.member.permissions.has('Administrator') && !isOwner(message.author.id)) {
      return sendError(message, 'Missing Permission', 'You need Administrator permission to configure VC settings.');
    }

    const config = readJSON(VC_CONFIG_PATH, {});
    const guildConfig = config[message.guild.id] || {};
    const role = await resolveRole(message.guild, args.join(' '));

    if (!role) {
      const roleId = guildConfig.vcBanRole;
      const roleObj = roleId ? message.guild.roles.cache.get(roleId) : null;
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setTitle('⌵ VC Setup')
        .setDescription(`> **VC Ban Role:** ${roleObj ? `${roleObj.name} (${roleId})` : '*Not set*'}`)
        .setColor(BLURPLE)
        .addFields({ name: 'Usage', value: '`vcsetup @role` — set the VC Ban role', inline: false });
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    guildConfig.vcBanRole = role.id;
    config[message.guild.id] = guildConfig;
    writeJSON(VC_CONFIG_PATH, config);

    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription(`> ✓ **VC Ban Role Set**\n> ${role.name} (${role.id})`)
      .setColor(BLURPLE);
    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};
