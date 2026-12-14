const { readJSON } = require('../utils/storage.js');
const { COLORS, sendError, sendAction } = require('../utils/ui.js');

const PROTECTED_PATH = './data/protected.json';

function isProtected(guildId, userId) {
  const data = readJSON(PROTECTED_PATH, {});
  return Array.isArray(data[guildId]) && data[guildId].includes(userId);
}

module.exports = {
  name: 'nickme',
  aliases: ['mynick'],
  description: 'Change your own nickname',
  async execute(message, args, client) {
    try {
      const target = message.member;
      const oldName = target.nickname || target.user.globalName || target.user.username;
      const newNick = args.join(' ').trim();

      if (!isProtected(message.guild.id, message.author.id)) {
        return sendError(message, 'Access Denied', 'You must be protected to use this command.');
      }

      if (!newNick) {
        if (!target.nickname) {
          return sendError(message, 'No Nickname', `${target} is already using their default name.`);
        }
        await target.setNickname(null, 'Overcross: protected self nickname reset');
        return sendAction(message, 'Reset your nickname to default');
      }

      await target.setNickname(newNick, 'Overcross: protected self nickname change');
      return sendAction(message, `Changed your nickname to \`${newNick}\``);
    } catch (error) {
      console.error('Nickme error:', error);
      return sendError(message, 'Action Failed', 'Something went wrong.');
    }
  },
  preview: async (message, client) => {
    const embed = new EmbedBuilder().setColor(COLORS.blurple).setTitle('⛨ Nickname Updated').setDescription('> Your nickname has been changed.');
    return { embeds: [embed] };
  },
};