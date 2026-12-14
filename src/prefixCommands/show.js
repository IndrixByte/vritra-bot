const axios = require('axios');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

function errorEmbed(message, description, client) {
  const embed = new EmbedBuilder()
    .setDescription(description)
    .setColor(ERROR_COLOR);
  return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
}

module.exports = {
  name: 'show',
  aliases: ['movie'],
  description: 'Search for a movie on TMDB',
  usage: 'show <query>',
  async execute(message, args, client) {
    const token = process.env.TMDB_ACCESS_TOKEN;
    if (!token) {
      return errorEmbed(message, '> ✗ **Configuration Error**\n> `TMDB_ACCESS_TOKEN` is not set in `.env`.', client);
    }

    const query = args.join(' ');
    if (!query) {
      return errorEmbed(message, '> ✗ **Invalid Usage**\n> Usage: `show <query>`', client);
    }

    try {
      const response = await axios.get('https://api.themoviedb.org/3/search/movie', {
        params: { query, include_adult: false, language: 'en-US', page: 1 },
        headers: {
          accept: 'application/json',
          Authorization: `Bearer ${token}`
        }
      });

      const results = response.data.results;
      if (!results || results.length === 0) {
        return errorEmbed(message, `> ✗ **No Results**\n> No movie found for: ${query}`, client);
      }

      const movie = results[0];
      const embed = new EmbedBuilder()
        .setTitle(movie.title)
        .setDescription(movie.overview || '*No overview available.*')
        .setColor(BLURPLE)
        .addFields(
          { name: 'Release Date', value: movie.release_date || 'N/A', inline: true },
          { name: 'Rating', value: `${movie.vote_average}/10`, inline: true },
          { name: 'Popularity', value: String(movie.popularity), inline: true }
        )
        .setFooter({ text: `TMDB • ${movie.original_language.toUpperCase()}` });

      if (movie.poster_path) {
        embed.setImage(`https://image.tmdb.org/t/p/w500${movie.poster_path}`);
      }

      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    } catch (error) {
      console.error('TMDB error:', error.response ? error.response.status : error.message);
      return errorEmbed(message, '> ✗ **Action Failed**\n> Could not reach the TMDB API.', client);
    }
  }
};
