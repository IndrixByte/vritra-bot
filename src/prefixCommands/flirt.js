const axios = require('axios');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { resolveMember } = require('../utils/resolve.js');
const { getUserGender } = require('../utils/gender.js');
const { sendUsage } = require('../utils/ui.js');

const MODEL = 'gemini-3.5-flash-lite';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

async function gemini(apiKey, prompt) {
  const res = await axios.post(`${GEMINI_URL}?key=${apiKey}`, {
    contents: [{ parts: [{ text: prompt }] }],
  }, { timeout: 20000 });
  const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return text?.trim() || null;
}

async function gatherContext(message, client, args) {
  const cmd = args[0] ? args[0].toLowerCase() : '';
  let a = [...args];
  if (a[0] && a[0].toLowerCase() === cmd) a.shift();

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
  if (!target) return { target: null, cmd, a };

  const senderMember = message.member || (message.guild ? await message.guild.members.fetch(message.author.id).catch(() => null) : null);
  const targetMember = message.guild ? await message.guild.members.fetch(target.id).catch(() => null) : null;
  const senderGender = getUserGender(senderMember);
  const targetGender = getUserGender(targetMember);

  const topRoles = (m) => m ? m.roles.cache.filter(r => r.name !== '@everyone').sort((x, y) => y.position - x.position).first(3).map(r => r.name) : [];
  const senderRoles = topRoles(senderMember);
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

  return { target, cmd, a, senderGender, targetGender, senderRoles, targetRoles, repliedMsg, targetRecent, senderMember, targetMember };
}

function buildEmbed(message, target, line, type) {
  const embed = new EmbedBuilder()
    .setColor(0x2B2D31)
    .setAuthor({ name: `${message.author.username} → ${target.username}`, iconURL: message.author.displayAvatarURL({ size: 64 }) })
    .setThumbnail(target.displayAvatarURL({ size: 64 }))
    .setDescription(line);
  return embed;
}

module.exports = { name: 'flirt', description: 'Flirt with a user', usage: 'flirt <@user> [smooth|tease|poetic|chaotic]', async execute(message, args, client) {
  const ctx = await gatherContext(message, client, args);
  if (!ctx.target) return sendUsage(message, 'flirt <@user> [smooth|tease|poetic|chaotic]');
  const style = (ctx.a[0] || 'smooth').toLowerCase();
  const apiKey = process.env.GEMINI_API_KEY;
  const prompt = `You are a witty Discord user. Generate 1-2 punchy, witty, non-cringe flirt lines from ${message.author.username} (${ctx.senderGender}) to ${ctx.target.username} (${ctx.targetGender}). Style: ${style}. Riff naturally off what the target recently said: ${ctx.targetRecent.join(' | ') || 'nothing'}. Replied message: ${ctx.repliedMsg?.content || 'none'}. Sender roles: ${ctx.senderRoles.join(', ')}. Target roles: ${ctx.targetRoles.join(', ')}. No hashtags, no cliches. Output only the lines.`;
  const line = await gemini(apiKey, prompt).catch(() => null) || 'hey';
  const embed = buildEmbed(message, ctx.target, line, 'flirt');
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`flirt_reroll_${message.id}`).setLabel('↻ Reroll').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`flirt_back_${message.id}`).setLabel('↩ Flirt Back').setStyle(ButtonStyle.Primary),
  );
  const msg = await message.reply({ embeds: [embed], components: [row], allowedMentions: { parse: [], repliedUser: false } });

  const collector = msg.createMessageComponentCollector({ time: 60000 });
  collector.on('collect', async (i) => {
    if (i.customId === `flirt_reroll_${message.id}`) {
      if (i.user.id !== message.author.id) return i.reply({ content: 'Only the author can reroll.', ephemeral: true });
      const newLine = await gemini(apiKey, prompt).catch(() => null) || line;
      await i.update({ embeds: [buildEmbed(message, ctx.target, newLine, 'flirt')], components: [row] });
    } else if (i.customId === `flirt_back_${message.id}`) {
      if (i.user.id !== ctx.target.id) return i.reply({ content: 'Only the target can flirt back.', ephemeral: true });
      const reversePrompt = `Generate 1-2 punchy flirt lines from ${ctx.target.username} (${ctx.targetGender}) back at ${message.author.username} (${ctx.senderGender}), riffing off recent chat. No hashtags. Output only lines.`;
      const backLine = await gemini(apiKey, reversePrompt).catch(() => null) || 'hey back';
      const backEmbed = new EmbedBuilder().setColor(0x2B2D31).setAuthor({ name: `${ctx.target.username} → ${message.author.username}` }).setThumbnail(message.author.displayAvatarURL({ size: 64 })).setDescription(backLine);
      await i.reply({ embeds: [backEmbed], allowedMentions: { parse: [], repliedUser: false } });
    }
  });
  return msg;
} };
