const { resolveUser } = require('../utils/resolve.js');
const { sendAction, sendError } = require('../utils/ui.js');
const afkService = require('../services/afkService.js');

function parseMoodUser(rest) {
  const matches = [];
  const regex = /(?:^|\s)(mood|user):/gi;
  let match;

  while ((match = regex.exec(rest)) !== null) {
    matches.push({
      key: match[1].toLowerCase(),
      index: match.index,
      start: match.index + match[0].length
    });
  }

  if (matches.length === 0) return null;

  matches.sort((a, b) => a.index - b.index);

  const result = {};
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const end = i + 1 < matches.length ? matches[i + 1].index : rest.length;
    const value = rest.slice(m.start, end).trim();
    if (value) result[m.key] = value;
  }

  const mood = result.mood || null;
  const userInput = result.user || null;

  if (mood && userInput) {
    return { mood, userInput };
  }
  if (mood && !userInput) {
    return { mood, userInput: null };
  }
  return null;
}

module.exports = {
  name: 'afk',
  aliases: [],
  description: 'Set AFK status, manage moods for pings while away',
  async execute(message, args, client) {
    const guildId = message.guild.id;
    const userId = message.author.id;

    if (args[0]?.toLowerCase() === 'afk') {
      args.shift();
    }

    if (args.length === 0) {
      afkService.setAFK(guildId, userId, null, message.id);
      const moods = afkService.getAllMoods(guildId, userId);
      const defaultMood = afkService.getDefaultMood(guildId, userId);
      afkService.prefetchMoodReplies(guildId, userId, { reason: null, moods, defaultMood, client });
      return sendAction(message, `You are now AFK`, '💤');
    }

    const sub = args[0]?.toLowerCase();

    if (sub === 'clear') {
      const targetInput = args[1];

      if (!targetInput) {
        afkService.clearDefaultMood(guildId, userId);
        return sendAction(message, `Cleared your overall AFK mood.`, '✓');
      }

      if (targetInput.toLowerCase() === 'all') {
        afkService.clearDefaultMood(guildId, userId);
        const moods = afkService.getAllMoods(guildId, userId);
        for (const targetId of Object.keys(moods)) {
          afkService.setMood(guildId, userId, targetId, null);
        }
        return sendAction(message, `Cleared your overall AFK mood and all per-user moods.`, '✓');
      }

      const target = await resolveUser(client, message.guild, targetInput);
      if (!target) {
        return sendError(message, 'User Not Found', `Could not find user: **${targetInput}**`);
      }

      if (target.id === userId) {
        return sendError(message, 'Invalid Target', 'You cannot clear a mood for yourself. Use `afk clear` for your overall mood.');
      }

      afkService.setMood(guildId, userId, target.id, null);
      return sendAction(message, `Cleared mood for **${target.username}**.`, '✓');
    }

    if (sub === 'moods' || sub === 'list') {
      const moods = afkService.getMoods(guildId, userId);
      const entries = Object.entries(moods);
      const defaultMood = afkService.getDefaultMood(guildId, userId);

      const lines = [];

      if (defaultMood) {
        lines.push(`**Overall Mood:** \`${defaultMood}\``);
      }

      if (entries.length === 0 && !defaultMood) {
        return sendAction(message, 'You have no saved moods.', 'ℹ️');
      }

      for (const [targetId, { mood }] of entries) {
        const user = client.users.cache.get(targetId) || await client.users.fetch(targetId).catch(() => null);
        const name = user ? user.username : `Unknown (${targetId})`;
        lines.push(`\`${name}\`: ${mood}`);
      }

      const embed = {
        color: 0x2B2D31,
        description: `**Your AFK Moods**\n${lines.join('\n')}`,
      };
      return message.reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } });
    }

    const rest = args.join(' ');

    if (sub === 'set' || rest.includes('mood:') || rest.includes('user:')) {
      const parsed = parseMoodUser(rest);
      if (!parsed || !parsed.mood) {
        return sendError(message, 'Invalid Syntax', 'Usage: `afk set mood:<emotion> [user:<username>]` (order does not matter).');
      }

      const { mood, userInput } = parsed;

      if (!userInput) {
        const isClear = mood.toLowerCase() === 'clear' || mood.toLowerCase() === 'none' || mood.toLowerCase() === 'off' || mood.toLowerCase() === 'remove';
        if (isClear) {
          afkService.clearDefaultMood(guildId, userId);
          return sendAction(message, `Cleared your overall AFK mood.`, '✓');
        }
        afkService.setDefaultMood(guildId, userId, mood);
        return sendAction(message, `Set overall AFK mood to **${mood}**.`, '✓');
      }

      const target = await resolveUser(client, message.guild, userInput);
      if (!target) {
        return sendError(message, 'User Not Found', `Could not find user: **${userInput}**`);
      }

      if (target.id === userId) {
        return sendError(message, 'Invalid Target', 'You cannot set a mood for yourself.');
      }

      const isClear = mood.toLowerCase() === 'clear' || mood.toLowerCase() === 'none' || mood.toLowerCase() === 'remove';
      const moodToSave = isClear ? null : mood;

      afkService.setMood(guildId, userId, target.id, moodToSave);

      if (isClear) {
        return sendAction(message, `Cleared mood for **${target.username}**.`, '✓');
      }
      return sendAction(message, `Set **${mood}** mood for **${target.username}**.`, '✓');
    }

    if (sub === 'mood') {
      const targetInput = args[1];
      const moodInput = args.slice(2).join(' ').trim();

      if (!targetInput) {
        return sendError(message, 'Invalid Syntax', 'Usage: `afk mood <@user|username|id> <mood|clear>`');
      }

      if (!moodInput) {
        return sendError(message, 'Missing Mood', 'Please provide a mood (e.g. roast, sweet, cold, hype) or "clear" to remove.');
      }

      const target = await resolveUser(client, message.guild, targetInput);
      if (!target) {
        return sendError(message, 'User Not Found', 'Could not find that user.');
      }

      if (target.id === userId) {
        return sendError(message, 'Invalid Target', 'You cannot set a mood for yourself.');
      }

      const isClear = moodInput.toLowerCase() === 'clear' || moodInput.toLowerCase() === 'none' || moodInput.toLowerCase() === 'remove';
      const moodToSave = isClear ? null : moodInput;

      afkService.setMood(guildId, userId, target.id, moodToSave);

      if (isClear) {
        return sendAction(message, `Cleared mood for **${target.username}**.`, '✓');
      }
      return sendAction(message, `Set mood for **${target.username}** to \`${moodInput}\`.`, '✓');
    }

    const reason = args.join(' ').trim();
    afkService.setAFK(guildId, userId, reason, message.id);
    const moods = afkService.getAllMoods(guildId, userId);
    const defaultMood = afkService.getDefaultMood(guildId, userId);
    afkService.prefetchMoodReplies(guildId, userId, { reason, moods, defaultMood, client });
    return sendAction(message, `AFK set · \`${reason}\``, '💤');
  },
};