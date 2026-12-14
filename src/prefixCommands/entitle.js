const { hasPermission } = require('../utils/checkPerms.js');
const { resolveMember } = require('../utils/resolve.js');
const { sendError, sendUsage, sendAction } = require('../utils/ui.js');
const { getTitle, setTitle, clearTitle, listTitles, parseTitleColor, MAX_TITLE_LENGTH, OWNER_DEFAULT_TITLE, OWNER_DEFAULT_COLOR, DEFAULT_COLOR } = require('../utils/titles.js');
const { COLORS, EMOJI, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const CLEAR_KEYWORDS = new Set(['clear', 'remove', 'none']);

function extractColorFromArgs(args) {
  if (!args.length) return { title: '', color: DEFAULT_COLOR };
  const last = args[args.length - 1];
  const color = parseTitleColor(last);
  const isNamedColor = Object.keys({ gold: 1, crimson: 1, red: 1, violet: 1, purple: 1, cyan: 1, blue: 1, pink: 1, rose: 1, emerald: 1, green: 1, white: 1 }).includes(last.toLowerCase());
  const isHex = /^#?[0-9a-fA-F]{6}$/.test(last);
  if (isNamedColor || isHex) {
    return { title: args.slice(0, -1).join(' ').trim(), color };
  }
  return { title: args.join(' ').trim(), color: DEFAULT_COLOR };
}

module.exports = {
  name: 'entitle',
  aliases: ['title', 'settitle', 'titles'],
  category: 'Moderation',
  description: 'Set, clear, or list custom titles for users (shown in wrapped & member)',
  permissions: 'Administrator or ManageGuild',
  async execute(message, args, client) {
    const first = args[0]?.toLowerCase();
    if (first === 'entitle' || first === 'title' || first === 'settitle' || first === 'titles') {
      args.shift();
    }

    if (!args.length) {
      const guildTitles = listTitles(message.guild.id);
      if (!guildTitles.length) {
        return sendError(message, 'No Titles', 'No custom titles set in this server.');
      }
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setColor(COLORS.darkGray)
        .setTitle(`${EMOJI.diamond} Hall of Fame — Custom Titles`)
        .setDescription(
          guildTitles
            .map(({ userId, title, color }) => `<@${userId}> — **${title}** \`${color}\``)
            .join('\n')
        )
        .setFooter({ text: `${guildTitles.length} titled member${guildTitles.length !== 1 ? 's' : ''}` });
      return message.reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } });
    }

    if (!hasPermission(message, ['Administrator', 'ManageGuild'])) {
      return sendError(message, 'Missing Permission', 'You need Administrator or Manage Server permission to set/clear titles.');
    }

    const targetInput = args[0];
    if (!targetInput) {
      return sendUsage(message, 'entitle <@user|id> <title | clear> [color]', 'entitle @user Main Character gold');
    }

    const target = await resolveMember(message.guild, targetInput);
    if (!target) {
      return sendError(message, 'User Not Found', 'Could not resolve that user.');
    }

    const titleArgs = args.slice(1);
    const isClear = CLEAR_KEYWORDS.has(titleArgs[0]?.toLowerCase());

    if (isClear) {
      const cleared = clearTitle(message.guild.id, target.id);
      if (cleared) {
        return sendAction(message, `Cleared custom title for **${target.user.username}**.`);
      }
      return sendError(message, 'No Title Set', 'That user does not have a custom title.');
    }

    const { title, color } = extractColorFromArgs(titleArgs);

    if (!title) {
      return sendUsage(message, 'entitle <@user|id> <title | clear> [color]', 'entitle @user Main Character gold');
    }

    if (title.length > MAX_TITLE_LENGTH) {
      return sendError(message, 'Title Too Long', `Maximum title length is ${MAX_TITLE_LENGTH} characters.`);
    }

    setTitle(message.guild.id, target.id, title, color);
    return sendAction(message, `Granted **${target.user.username}** the title **${title}** \`${color}\`.`);
  },
};