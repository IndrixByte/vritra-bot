const messageCreate = require('./messageCreate.js');

const PREFIX = "'";

module.exports = {
  name: 'messageCreate',
  async execute(message, client) {
    if (message.author?.bot || !message.guild) return;
    if (message.content.trim() !== PREFIX) return;
    if (!message.reference?.messageId) return;

    let targetMsg = await message.fetchReference().catch(() => null);
    if (!targetMsg) return;

    // If replying to the bot's output, follow one hop up to the original command message
    if (targetMsg.author?.bot && targetMsg.reference?.messageId) {
      const parentMsg = await targetMsg.fetchReference().catch(() => null);
      if (parentMsg) targetMsg = parentMsg;
    }

    if (!targetMsg.content || !targetMsg.content.startsWith(PREFIX)) return;
    if (!targetMsg.content.slice(PREFIX.length).trim()) return;

    const proxyMessage = new Proxy(message, {
      get(target, prop) {
        if (prop === 'content') return targetMsg.content;
        if (prop === 'mentions') return targetMsg.mentions;
        const val = Reflect.get(target, prop, target);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });

    try {
      await messageCreate.execute(proxyMessage, client);
    } catch (error) {
      console.error('Command repeat execution error:', error);
    }
  },
};