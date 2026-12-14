const axios = require('axios');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

function errorEmbed(message, description) {
  const embed = new EmbedBuilder()
    .setDescription(description)
    .setColor(ERROR_COLOR);
  return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
}

module.exports = {
  name: 'news',
  aliases: [],
  description: 'Show top headlines from GNews',
  async execute(message, args, client) {
    const key = process.env.GNEWS_API_KEY;
    if (!key) {
      return errorEmbed(message, '> ✗ **Configuration Error**\n> `GNEWS_API_KEY` is not set in `.env`.');
    }

    try {
      const response = await axios.get('https://gnews.io/api/v4/top-headlines', {
        params: { token: key, max: 3, lang: 'en', country: 'us' }
      });

      const articles = response.data.articles;
      if (!articles || articles.length === 0) {
        return errorEmbed(message, '> ✗ **No Results**\n> No headlines available right now.');
      }

      const embed = new EmbedBuilder()
        .setTitle('◈ Top Headlines')
        .setColor(BLURPLE)
        ;

      articles.forEach((article, index) => {
        embed.addFields({
          name: `${index + 1}. ${article.title}`,
          value: (article.description || '*No description*') + `\n[Read more](${article.url})`,
          inline: false
        });
      });

      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    } catch (error) {
      console.error('GNews error:', error.response ? error.response.status : error.message);
      return errorEmbed(message, '> ✗ **Action Failed**\n> Could not reach the GNews API.');
    }
  }
};
