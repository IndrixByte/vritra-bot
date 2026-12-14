const { processSkullReaction } = require('../utils/skullboard.js');

module.exports = {
  name: 'messageReactionAdd',
  async execute(reaction, user) {
    if (reaction.partial) {
      try {
        await reaction.fetch();
      } catch (error) {
        console.error('Failed to fetch partial reaction:', error);
        return;
      }
    }

    if (!reaction.message.guild || reaction.message.author.bot) return;

    await processSkullReaction(reaction.message, reaction, user, null, true);
  }
};