const { EmbedBuilder } = require('discord.js');
const { resolveMember, resolveUser } = require('../utils/resolve.js');
const { sendUsage } = require('../utils/ui.js');

const FRAME_INTERVAL = 400;
const TOTAL_FRAMES = 25;

const MALE_ROLE_REGEX = /\b(male|m)\b/i;
const FEMALE_ROLE_REGEX = /\b(female|f)\b/i;

function getGenderChar(member) {
  if (!member?.roles?.cache) return '[M]';
  const roles = member.roles.cache.map((r) => r.name);
  const hasMale = roles.some((name) => MALE_ROLE_REGEX.test(name));
  const hasFemale = roles.some((name) => FEMALE_ROLE_REGEX.test(name));
  if (hasMale) return '[M]';
  if (hasFemale) return '[F]';
  return '[M]';
}

function buildFrames(leftChar, rightChar) {
  const frames = [];
  const l = leftChar.slice(1, -1);
  const r = rightChar.slice(1, -1);

  // Phase 1: Approach (Frames 0-4)
  frames.push(`${leftChar}       ${rightChar}`);
  frames.push(` ${leftChar}     ${rightChar}`);
  frames.push(`  ${leftChar}   ${rightChar}`);
  frames.push(`   ${leftChar}${rightChar}`);
  frames.push(`    ${leftChar}${rightChar}`);

  // Phase 2: Contact & Embrace (Frames 5-9)
  frames.push(`    ${leftChar}${rightChar}`);
  frames.push(`   /${l}| |${r}\\`);
  frames.push(`   |${l}| |${r}|`);
  frames.push(`   |${l}| |${r}|`);
  frames.push(`    \\_|_/`);

  // Phase 3: The Act (Missionary Style) (Frames 10-19)
  frames.push(`    ${leftChar}${rightChar}\n    | |`);
  frames.push(`    ${leftChar} ${rightChar}\n     ^ ^`);
  frames.push(`    ${leftChar}${rightChar} \n      ^ ^`);
  frames.push(`    ${leftChar} ${rightChar} \n       ^^`);
  frames.push(`    ${leftChar}${rightChar}\n    | |`);
  frames.push(`    ${leftChar} ${rightChar}\n     ^ ^`);
  frames.push(`    ${leftChar}${rightChar} \n      ^ ^`);
  frames.push(`    ${leftChar} ${rightChar} \n       ^^`);
  frames.push(`    ${leftChar}${rightChar}\n    | |`);
  frames.push(`    ${leftChar} ${rightChar}\n     ^ ^`);

  // Phase 4: Intensity (Frames 20-24)
  frames.push(`    ${leftChar}${rightChar}\n    ! !`);
  frames.push(`    ${leftChar} ${rightChar}\n     !!`);
  frames.push(`    ${leftChar}${rightChar} \n      !!`);
  frames.push(`    ${leftChar} ${rightChar} \n       !!!`);
  frames.push(`    ${leftChar}${rightChar}\n    !!!`);

  return frames;
}

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function playSexAnimation(message, author, target) {
  const authorMember = message.guild?.members.cache.get(author.id);
  const targetMember = message.guild?.members.cache.get(target.id);

  const leftChar = getGenderChar(authorMember);
  const rightChar = getGenderChar(targetMember);

  const authorName = author.globalName || author.username;
  const targetName = target.globalName || target.username;

  const frames = buildFrames(leftChar, rightChar);

  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle(`${authorName} → ${targetName}`)
    .setDescription('```text\n' + frames[0] + '\n```');

  const msg = await message.reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
  if (!msg) return;

  for (let i = 1; i < frames.length; i++) {
    await delay(FRAME_INTERVAL);
    try {
      const newEmbed = EmbedBuilder.from(embed).setDescription('```text\n' + frames[i] + '\n```');
      await msg.edit({ embeds: [newEmbed], allowedMentions: { parse: [], repliedUser: false } }).catch(() => {});
    } catch {
      break;
    }
  }
}

function resolveTarget(message, args, client) {
  if (message.reference?.messageId) {
    return message.channel.messages.fetch(message.reference.messageId).catch(() => null).then((ref) => ref?.author || null);
  }
  return null;
}

module.exports = {
  name: 'sex',
  description: 'Play a sex animation with another user',
  usage: 'sex <@user|id>',
  async execute(message, args, client) {
    let a = [...args];
    if (a[0] && a[0].toLowerCase() === 'sex') a.shift();

    let target = await resolveTarget(message, args, client);
    if (!target) {
      const q = a.join(' ').trim();
      if (q) {
        const member = message.guild ? await resolveMember(message.guild, q).catch(() => null) : null;
        target = member ? member.user : await resolveUser(client, message.guild, q).catch(() => null);
      }
    }
    if (!target) return sendUsage(message, 'sex <@user|id>');

    if (target.id === message.author.id) {
      return sendUsage(message, 'You cannot use this command on yourself.');
    }

    await message.channel.sendTyping().catch(() => {});
    return playSexAnimation(message, message.author, target);
  },
};