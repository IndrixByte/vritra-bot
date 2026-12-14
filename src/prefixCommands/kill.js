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
  name: 'kill',
  description: 'Kaomoji KO animation',
  usage: 'kill <@user|id>',
  async execute(message, args, client) {
    let a = [...args];
    if (a[0] && a[0].toLowerCase() === 'kill') a.shift();

    let target = await resolveTarget(message, args, client);
    if (!target) {
      const q = a.join(' ').trim();
      if (q) {
        const member = message.guild ? await resolveMember(message.guild, q).catch(() => null) : null;
        target = member ? member.user : await resolveUser(client, message.guild, q).catch(() => null);
      }
    }
    if (!target) return sendUsage(message, 'kill <@user|id>');
    if (target.id === message.author.id) return sendError(message, 'Kill', "You can't kill yourself.");

    await message.channel.sendTyping().catch(() => {});
    return playGifAnimation(message, 'kill', message.author, target);
  },
};