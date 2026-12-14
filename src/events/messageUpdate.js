const { editSnipes, pushSnipe } = require('../prefixCommands/snipe.js');
const messageCreate = require('./messageCreate.js');

const PREFIX = "'";

module.exports = {
  name: 'messageUpdate',
  async execute(oldMessage, newMessage, client) {
    if (newMessage.partial) {
      try {
        newMessage = await newMessage.fetch();
      } catch {
        return;
      }
    }

    if (!newMessage.guild || newMessage.author?.bot) return;

    if (!oldMessage.partial && oldMessage.content === newMessage.content) return;

    if (!oldMessage.partial) {
      pushSnipe(editSnipes, oldMessage.channel.id, {
        author: oldMessage.author,
        oldContent: oldMessage.content,
        newContent: newMessage.content,
        channelId: oldMessage.channel.id,
        guildId: oldMessage.guild.id,
      });
    } else if (Date.now() - newMessage.createdTimestamp > 5 * 60 * 1000) {
      return;
    }

    if (!newMessage.content || !newMessage.content.startsWith(PREFIX)) return;
    if (!newMessage.content.slice(PREFIX.length).trim()) return;

    try {
      await messageCreate.execute(newMessage, client);
    } catch (error) {
      console.error('Edited command execution error:', error);
    }
  },
};