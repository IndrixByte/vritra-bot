const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'dossier',
  aliases: ['record'],
  description: 'View moderation dossier for a user',
  usage: 'dossier [@user|id]',
  permissions: 'ModerateMembers',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ModerateMembers')) {
      return sendError(message, 'Missing Permission', 'You need Moderate Members permission.');
    }

    const user = await resolveUser(client, message.guild, args[0]) || message.author;
    const member = await message.guild.members.fetch(user.id).catch(() => null);

    const jails = readJSON('./data/jails.json', {})[message.guild.id] || {};
    const protectedList = readJSON('./data/protected.json', {})[message.guild.id] || [];
    const dnrData = readJSON('./data/dnr.json', {})[message.guild.id] || {};
    const roleHist = readJSON('./data/role_history.json', {})[message.guild.id]?.[user.id] || [];

    const isJailed = !!jails[user.id];
    const isProtected = protectedList.includes(user.id);
    const hasDnr = !!dnrData[user.id];

    const embed = new EmbedBuilder()
      .setTitle(`Dossier — ${user.tag}`)
      .setThumbnail(user.displayAvatarURL({ dynamic: true, size: 128 }))
      .setColor(COLORS.blurple)
      .addFields(
        { name: 'User ID', value: `\`${user.id}\``, inline: true },
        { name: 'Account Created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
        { name: 'Joined Server', value: member ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Not in server', inline: true },
        { name: 'Jailed', value: isJailed ? 'Yes' : 'No', inline: true },
        { name: 'Protected', value: isProtected ? 'Yes' : 'No', inline: true },
        { name: 'DNR Entry', value: hasDnr ? 'Yes' : 'No', inline: true },
        { name: 'Role Changes Logged', value: `${roleHist.length}`, inline: true },
        { name: 'Timed Out', value: member?.communicationDisabledUntil ? `<t:${Math.floor(member.communicationDisabledUntil.getTime() / 1000)}:R>` : 'No', inline: true }
      );

    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};