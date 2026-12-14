const { processSkullReaction } = require('../utils/skullboard.js');
const { reactionSnipes, pushSnipe } = require('../prefixCommands/snipe.js');

module.exports = {
  name: 'messageReactionRemove',
  async execute(reaction, user) {
    if (reaction.partial) {
      try {
        await reaction.fetch();
      } catch (error) {
        console.error('Failed to fetch partial reaction:', error);
        return;
      }
    }

    if (!reaction.message.guild) return;

    if (user && !user.bot) {
      pushSnipe(reactionSnipes, reaction.message.channel.id, {
        user,
        emoji: reaction.emoji,
        message: reaction.message
      });
    }

    if (reaction.message.author?.bot) return;
    await processSkullReaction(reaction.message, reaction, user, null, false);
  }
};