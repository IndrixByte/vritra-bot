const axios = require('axios');
const { EmbedBuilder } = require('discord.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');

function shortText(text, max = 80) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_API_KEY}`;

const cooldowns = new Map();
const COOLDOWN_MS = 5000;

function buildPrompt(sourceText, targetLang) {
  return `You are a translation engine. Reply ONLY with valid JSON matching the schema: { "detected": "Language / Dialect", "translation": "..." }.

Rules:
- \`detected\`: return ONLY a concise 1–2 word language/dialect label (e.g. "Hinglish", "Spanish", "Egyptian Arabic", "Punjabi"). Never parenthetical explanations like "(Hindi written in Latin script)".
- Accurately identify the source language, regional dialect, romanized script (e.g. Hinglish, Arabizi, Romanji), or internet slang in the source text.
- Translate naturally into ${targetLang}, preserving tone, humor, and intent rather than stiff word-for-word translation.
- Do not include markdown fences or any text outside the JSON object.

Source text:
${sourceText}`;
}

module.exports = {
  name: 'translate',
  aliases: ['tr'],
  description: 'Translate text with Gemini',
  usage: 'tr [to:<language>] <text> | reply to a message with \'tr [language]',
  permissions: 'Everyone',
  async execute(message, args, client) {
    if (!GEMINI_API_KEY) {
      return sendError(message, 'Translate Unavailable', 'Gemini API key is not configured. Set `GEMINI_API_KEY` in `.env`.');
    }

    if (args[0] && /^(['"]?)(translate|tr)\1?$/i.test(args[0])) {
      args.shift();
    }

    let sourceText;
    let sourceAuthor;
    let targetLang = 'English';

    if (message.reference?.messageId) {
      let ref;
      try {
        ref = await message.fetchReference();
      } catch {
        return sendError(message, 'Reference Error', 'Could not fetch the referenced message.');
      }
      sourceText = ref && ref.content ? ref.content : '';
      sourceAuthor = ref?.author;
      if (!sourceText.trim()) {
        return sendError(message, 'Empty Message', 'The referenced message has no text to translate.');
      }
      targetLang = args.join(' ').trim() || 'English';
    } else {
      const toIndex = args.findIndex((a) => /^to:.+/i.test(a));
      if (toIndex !== -1) {
        targetLang = args[toIndex].slice(3).trim() || 'English';
        args.splice(toIndex, 1);
      }
      sourceText = args.join(' ').trim();
      if (!sourceText) {
        return sendError(message, 'Nothing to Translate', 'Reply to a message with `\'tr [language]` or type `\'tr [to:language] <text>`.');
      }
    }

    const userId = message.author.id;
    const now = Date.now();
    const lastUsed = cooldowns.get(userId) || 0;
    if (now - lastUsed < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - (now - lastUsed)) / 1000);
      return sendError(message, 'Slow Down', `Please wait ${waitSec}s before using \`'tr\` again.`);
    }
    cooldowns.set(userId, now);

    const thinkingMsg = await message.reply('◷ Translating...').catch(() => null);

    try {
      const response = await axios.post(
        GEMINI_URL,
        {
          contents: [{ parts: [{ text: buildPrompt(sourceText, targetLang) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                detected: { type: 'STRING' },
                translation: { type: 'STRING' }
              },
              required: ['detected', 'translation']
            }
          }
        },
        { timeout: 10000, headers: { 'Content-Type': 'application/json' } }
      );

      const rawText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = {};
      }

      if (!data || !data.translation) {
        if (thinkingMsg) await thinkingMsg.delete().catch(() => {});
        return sendError(message, 'Translation Failed', 'Gemini did not return a translation. Please try again.');
      }

      const embed = brandEmbed(new EmbedBuilder(), client)
        .setColor(COLORS.violet)
        .setAuthor({
          name: `${data.detected || 'Unknown'} → ${targetLang}`,
          iconURL: (sourceAuthor || message.author).displayAvatarURL({ size: 64 })
        })
        .setDescription(`**${data.translation}**\n-# ${shortText(sourceText)}`);

      if (thinkingMsg) {
        await thinkingMsg.edit({ content: '', embeds: [embed] }).catch(() => {});
      } else {
        await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
      }
    } catch (error) {
      console.error('Gemini translate error:', error.response?.status || error);
      if (thinkingMsg) await thinkingMsg.delete().catch(() => {});
      const status = error.response?.status;
      const body = error.response?.data?.error?.message || error.message || '';
      if (status === 429 || /429|overloaded|high demand|quota/i.test(`${status} ${body}`)) {
        return sendError(message, 'High Demand', 'Gemini is at capacity right now. Please try again shortly.');
      }
      return sendError(message, 'Translation Error', 'Failed to translate. Please try again later.');
    }
  }
};
