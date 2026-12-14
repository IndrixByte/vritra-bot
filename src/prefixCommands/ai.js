const { EmbedBuilder } = require('discord.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');

const userContexts = new Map();
const cooldowns = new Map();
const MAX_CONTEXT = 3;
const COOLDOWN_MS = 5000;
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

let OpenAI;
try {
  OpenAI = require('openai');
} catch {
  console.warn('OpenAI package not installed. AI command will not work.');
}

const openai = OpenAI && process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

module.exports = {
  name: 'ai',
  aliases: ['ask', 'gpt'],
  description: 'Chat with AI',
  usage: 'ai <prompt>',
  async execute(message, args, client) {
    if (!openai) {
      return sendError(message, 'AI Unavailable', 'OpenAI API key not configured. Set `OPENAI_API_KEY` in `.env`.');
    }

    const prompt = args.join(' ').trim();
    if (!prompt) {
      return sendError(message, 'Invalid Usage', 'Usage: `\'ai <prompt>` (or `\'ai clear` to reset context)');
    }

    const userId = message.author.id;
    if (prompt.toLowerCase() === 'clear') {
      userContexts.delete(userId);
      const cleared = new EmbedBuilder()
        .setDescription('> ✓ **Context Cleared**\n> Your AI conversation history has been reset.')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(cleared, client)] }).catch(() => {});
    }

    const now = Date.now();
    const lastUsed = cooldowns.get(userId) || 0;
    if (now - lastUsed < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - (now - lastUsed)) / 1000);
      return sendError(message, 'Slow Down', `Please wait ${waitSec}s before using \`'ai\` again.`);
    }
    cooldowns.set(userId, now);

    if (!userContexts.has(userId)) {
      userContexts.set(userId, []);
    }

    const context = userContexts.get(userId);
    context.push({ role: 'user', content: prompt });

    if (context.length > MAX_CONTEXT * 2) {
      context.splice(0, context.length - MAX_CONTEXT * 2);
    }

    const thinkingMsg = await message.reply('◷ Thinking...').catch(() => null);

    try {
      const completion = await openai.chat.completions.create({
        model: MODEL,
        messages: [
          { role: 'system', content: 'You are a helpful assistant in a Discord server. Keep responses concise and friendly.' },
          ...context
        ],
        max_tokens: 700,
        temperature: 0.7
      });

      const rawResponse = completion.choices[0]?.message?.content || 'No response generated.';
      context.push({ role: 'assistant', content: rawResponse });

      if (context.length > MAX_CONTEXT * 2) {
        context.splice(0, context.length - MAX_CONTEXT * 2);
      }

      const description = rawResponse.length > 4000 ? `${rawResponse.slice(0, 3997)}...` : rawResponse;
      const embed = new EmbedBuilder()
        .setDescription(description)
        .setColor(COLORS.blurple)
        .setAuthor({ name: message.author.tag, iconURL: message.author.displayAvatarURL({ dynamic: true }) })
        .setFooter({ text: `Model: ${MODEL} | Context: ${Math.ceil(context.length / 2)}/${MAX_CONTEXT}` });

      if (thinkingMsg) {
        await thinkingMsg.edit({ content: '', embeds: [embed] }).catch(() => {});
      } else {
        await message.reply({ embeds: [embed] }).catch(() => {});
      }
    } catch (error) {
      console.error('OpenAI API error:', error);
      if (thinkingMsg) {
        await thinkingMsg.delete().catch(() => {});
      }
      return sendError(message, 'AI Error', 'Failed to get AI response. Please try again later.');
    }
  }
};