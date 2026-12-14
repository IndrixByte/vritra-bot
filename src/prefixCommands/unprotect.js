const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed, sendAction } = require('../utils/ui.js');
const { resolveMember } = require('../utils/resolve.js');
const { isOwner: isAbsolute } = require('../utils/owner.js');
const { EmbedBuilder } = require('discord.js');

const PROTECTED_PATH = './data/protected.json';

function getProtectedData() { return readJSON(PROTECTED_PATH, {}); }
function saveProtectedData(data) { writeJSON(PROTECTED_PATH, data); }

function checkPermit(guildId, userId) {
  const data = readJSON('./data/protection_permits.json', {});
  return Array.isArray(data[guildId]) && data[guildId].includes(userId);
}

module.exports = {
  name: 'unprotect',
  aliases: ['revoke'],
  description: 'Lift protection from a user',
  async execute(message, args, client) {
    if (!message.guild) return;
    const isAbsoluteUser = isAbsolute(message.author.id);
    const hasPermit = checkPermit(message.guild.id, message.author.id);
    if (!isAbsoluteUser && !hasPermit) {
      return sendError(message, 'Access Denied', 'This feature is not reachable to mere mortals.');
    }
    let targetArgs = args;
    if (targetArgs[0]?.toLowerCase() === 'unprotect' || targetArgs[0]?.toLowerCase() === 'revoke') {
      targetArgs = targetArgs.slice(1);
    }
    const targetInput = targetArgs.join(' ').trim();
    const targetMember = await resolveMember(message.guild, targetInput);
    if (!targetMember) return sendError(message, 'Invalid Usage', 'Usage: `unprotect <@user|id>`');
    const data = getProtectedData();
    if (!data[message.guild.id] || !data[message.guild.id].includes(targetMember.id)) {
      return sendError(message, 'Not Protected', `${targetMember} is not currently shielded.`);
    }
    data[message.guild.id] = data[message.guild.id].filter(id => id !== targetMember.id);
    saveProtectedData(data);
    return sendAction(message, `Removed protection from **${targetMember.user.username}**`);
  },
  preview: async (message, client) => {
    const embed = brandEmbed(new EmbedBuilder(), client).setColor(COLORS.red).setTitle('✕ Protection Revoked').setDescription('> This user is no longer protected.');
    return { embeds: [embed] };
  },
};
