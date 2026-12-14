const { playGifAnimation } = require('../utils/rpAnim.js');
const { resolveMember, resolveUser } = require('../utils/resolve.js');
const { sendError, sendUsage } = require('../utils/ui.js');

function resolveTarget(message, args, client) {
  if (message.reference?.messageId) {
    return message.channel.messages.fetch(message.reference.messageId).catch(() => null).then((ref) => ref?.author || null);
  }
  return null;
}

module.exports = {
  name: 'kiss',
  description: 'Send a kaomoji kiss animation',
  usage: 'kiss <@user|id>',
  async execute(message, args, client) {
    let a = [...args];
    if (a[0] && a[0].toLowerCase() === 'kiss') a.shift();

    let target = await resolveTarget(message, args, client);
    if (!target) {
      const q = a.join(' ').trim();
      if (q) {
        const member = message.guild ? await resolveMember(message.guild, q).catch(() => null) : null;
        target = member ? member.user : await resolveUser(client, message.guild, q).catch(() => null);
      }
    }
    if (!target) return sendUsage(message, 'kiss <@user|id>');

    await message.channel.sendTyping().catch(() => {});
    return playGifAnimation(message, 'kiss', message.author, target);
  },
};