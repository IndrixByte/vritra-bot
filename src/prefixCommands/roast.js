const axios = require('axios');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { resolveMember } = require('../utils/resolve.js');
const { getUserGender } = require('../utils/gender.js');
const { sendUsage } = require('../utils/ui.js');

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

async function gemini(apiKey, prompt) {
  const res = await axios.post(`${GEMINI_URL}?key=${apiKey}`, {
    contents: [{ parts: [{ text: prompt }] }],
  }, { timeout: 20000 });
  const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return text?.trim() || null;
}

async function gatherContext(message, client, args) {
  let a = [...args];
  if (a[0] && a[0].toLowerCase() === 'roast') a.shift();

  let target = null;
  if (message.reference?.messageId) {
    const ref = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
    if (ref) target = ref.author;
  }
  if (!target) {
    const q = a.join(' ').trim();
    if (q) {
      const member = message.guild ? await resolveMember(message.guild, q).catch(() => null) : null;
      target = member ? member.user : null;
    }
  }
  if (!target) return { target: null, a };

  const targetMember = message.guild ? await message.guild.members.fetch(target.id).catch(() => null) : null;
  const topRoles = (m) => m ? m.roles.cache.filter(r => r.name !== '@everyone').sort((x, y) => y.position - x.position).first(3).map(r => r.name) : [];
  const targetRoles = topRoles(targetMember);

  let repliedMsg = null;
  if (message.reference?.messageId) {
    repliedMsg = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
  }

  const recent = await message.channel.messages.fetch({ limit: 25 }).catch(() => null);
  const targetRecent = [];
  if (recent) {
    for (const m of recent.values()) {
      if (m.author?.id === target.id && m.content && m.id !== (repliedMsg?.id)) {
        targetRecent.push(m.content);
        if (targetRecent.length >= 4) break;
      }
    }
  }

  return { target, a, targetRoles, repliedMsg, targetRecent, targetMember };
}

function buildEmbed(message, target, line) {
  return new EmbedBuilder()
    .setColor(0x2B2D31)
    .setAuthor({ name: `${message.author.username} → ${target.username}`, iconURL: message.author.displayAvatarURL({ size: 64 }) })
    .setThumbnail(target.displayAvatarURL({ size: 64 }))
    .setDescription(line);
}

module.exports = { name: 'roast', description: 'Roast a user', usage: 'roast <@user>', async execute(message, args, client) {
  const ctx = await gatherContext(message, client, args);
  if (!ctx.target) return sendUsage(message, 'roast <@user>');
  const apiKey = process.env.GEMINI_API_KEY;
  const prompt = `You are a witty Discord user. Generate 1-2 sharp, funny Discord-style roast lines about ${ctx.target.username}. Based on their recent messages: ${ctx.targetRecent.join(' | ') || 'none'}. Replied message: ${ctx.repliedMsg?.content || 'none'}. Their roles: ${ctx.targetRoles.join(', ')}. PG-13/TOS-safe witty banter only, no slurs or self-harm/hate. Output only the lines.`;
  const line = await gemini(apiKey, prompt).catch(() => null) || '...';
  const embed = buildEmbed(message, ctx.target, line);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`roast_reroll_${message.id}`).setLabel('↻ Reroll').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`roast_back_${message.id}`).setLabel('↩ Roast Back').setStyle(ButtonStyle.Primary),
  );
  const msg = await message.reply({ embeds: [embed], components: [row], allowedMentions: { parse: [], repliedUser: false } });

  const collector = msg.createMessageComponentCollector({ time: 60000 });
  collector.on('collect', async (i) => {
    if (i.customId === `roast_reroll_${message.id}`) {
      if (i.user.id !== message.author.id) return i.reply({ content: 'Only the author can reroll.', ephemeral: true });
      const newLine = await gemini(apiKey, prompt).catch(() => null) || line;
      await i.update({ embeds: [buildEmbed(message, ctx.target, newLine)], components: [row] });
    } else if (i.customId === `roast_back_${message.id}`) {
      if (i.user.id !== ctx.target.id) return i.reply({ content: 'Only the target can roast back.', ephemeral: true });
      const reversePrompt = `Generate 1-2 sharp roast lines from ${ctx.target.username} back at ${message.author.username}, based on recent chat. PG-13 witty banter only. Output only lines.`;
      const backLine = await gemini(apiKey, reversePrompt).catch(() => null) || '...';
      const backEmbed = new EmbedBuilder().setColor(0x2B2D31).setAuthor({ name: `${ctx.target.username} → ${message.author.username}` }).setThumbnail(message.author.displayAvatarURL({ size: 64 })).setDescription(backLine);
      await i.reply({ embeds: [backEmbed], allowedMentions: { parse: [], repliedUser: false } });
    }
  });
  return msg;
} };
