const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, sendUsage, brandEmbed, sendAction } = require('../utils/ui.js');
const { resolveMember, resolveUser } = require('../utils/resolve.js');
const { isOwner: isAbsolute } = require('../utils/owner.js');
const { EmbedBuilder } = require('discord.js');

const PROTECTED_PATH = './data/protected.json';
const PERMITS_PATH = './data/protection_permits.json';

function getProtectedData() {
  return readJSON(PROTECTED_PATH, {});
}
function saveProtectedData(data) {
  writeJSON(PROTECTED_PATH, data);
}
function getPermitsData() {
  return readJSON(PERMITS_PATH, {});
}
function savePermitsData(data) {
  writeJSON(PERMITS_PATH, data);
}
function checkPermit(guildId, userId) {
  const data = getPermitsData();
  return Array.isArray(data[guildId]) && data[guildId].includes(userId);
}

function listProtected(message, client) {
  const data = getProtectedData();
  const ids = Array.isArray(data[message.guild.id]) ? data[message.guild.id] : [];
  const desc = ids.length ? ids.map(id => `<@${id}>`).join('\n') : 'No users are currently protected.';
  const embed = brandEmbed(new EmbedBuilder(), client)
    .setTitle('⛨ Protected Users')
    .setDescription(desc)
    .setColor(COLORS.blurple)
    .setFooter({ text: 'Security' });
  return message.reply({ embeds: [embed] }).catch(() => {});
}

module.exports = {
  name: 'protect',
  aliases: ['protection'],
  description: 'Protect a user from moderation actions',
    usage: 'protect <@user|id>',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (args[0]?.toLowerCase() === 'revoke') { args.shift(); return require('./unprotect.js').execute(message, args, client); }

    const isAbsoluteUser = isAbsolute(message.author.id);
    const hasPermit = checkPermit(message.guild.id, message.author.id);
    if (!isAbsoluteUser && !hasPermit) {
      return sendError(message, 'Access Denied', 'This feature is not reachable to mere mortals.');
    }

    if ((args[0]?.toLowerCase() === 'permit' && args[1]?.toLowerCase() === 'list') || args[0]?.toLowerCase() === 'permitlist' || args[0]?.toLowerCase() === 'permlist') {
      if (!isAbsoluteUser) {
        return sendError(message, 'Access Denied', 'This feature is not reachable to mere mortals.');
      }
      const data = getPermitsData();
      const ids = Array.isArray(data[message.guild.id]) ? data[message.guild.id] : [];
      const desc = ids.length ? ids.map(id => `<@${id}>`).join('\n') : 'No users have protection permits.';
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setTitle('⛨ Permitted Users')
        .setDescription(desc)
        .setColor(COLORS.blurple)
        .setFooter({ text: 'Security' });
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (args[0]?.toLowerCase() === 'permit') {
      if (!isAbsoluteUser) {
        return sendError(message, 'Access Denied', 'This feature is not reachable to mere mortals.');
      }
      const targetMember = await resolveMember(message.guild, args[1]);
      if (!targetMember) return sendUsage(message, 'protect permit <user>', 'protect permit @user');
      const user = targetMember.user;
      const data = getPermitsData();
      if (!data[message.guild.id]) data[message.guild.id] = [];
      if (!data[message.guild.id].includes(user.id)) data[message.guild.id].push(user.id);
      savePermitsData(data);
      const embed = brandEmbed(new EmbedBuilder(), client).setDescription(`> ✓ **Permit Granted**\n> <@${user.id}>`).setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (args[0]?.toLowerCase() === 'unpermit') {
      if (!isAbsoluteUser) {
        return sendError(message, 'Access Denied', 'This feature is not reachable to mere mortals.');
      }
      const targetMember = await resolveMember(message.guild, args[1]);
      if (!targetMember) return sendUsage(message, 'protect unpermit <user>', 'protect unpermit @user');
      const user = targetMember.user;
      const data = getPermitsData();
      if (data[message.guild.id]) data[message.guild.id] = data[message.guild.id].filter(id => id !== user.id);
      savePermitsData(data);
      const embed = brandEmbed(new EmbedBuilder(), client).setDescription(`> ✓ **Permit Revoked**\n> <@${user.id}>`).setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (args[0]?.toLowerCase() === 'list' || args[0]?.toLowerCase() === 'users') {
      return listProtected(message, client);
    }

    let targetArgs = args;
    if (targetArgs[0]?.toLowerCase() === 'protect' || targetArgs[0]?.toLowerCase() === 'protection') {
      targetArgs = targetArgs.slice(1);
    }
    const targetInput = targetArgs.join(' ').trim();
    const targetMember = await resolveMember(message.guild, targetInput);
    if (!targetMember) {
      console.error('[protect] failed to resolve:', { args, targetInput });
      return sendUsage(message, 'protect <user>', 'protect @user');
    }

    const targetId = targetMember.id;

    const data = getProtectedData();
    if (!data[message.guild.id]) data[message.guild.id] = [];

    if (data[message.guild.id].includes(targetId)) {
      return sendError(message, 'Already Protected', `${targetMember} is already shielded.`);
    }

    data[message.guild.id].push(targetId);
    saveProtectedData(data);

    return sendAction(message, `Protected **${targetMember.user.username}**`, '⛨');
  },
  preview: async (message, client) => {
    const embed = brandEmbed(new EmbedBuilder(), client).setColor(COLORS.blurple).setTitle('⛨ Protection Granted').setDescription('> This user is now protected.');
    return { embeds: [embed] };
  },
};

module.exports.listProtected = listProtected;
