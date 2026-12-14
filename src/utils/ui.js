const { EmbedBuilder } = require('discord.js');

const COLORS = {
  violet: 0x9B87F5,
  blurple: 0x5865F2,
  hotPink: 0xFF69B4,
  gold: 0xFEE75C,
  deepRed: 0xA83232,
  red: 0xED4245,
  darkGray: 0x2B2D31,
};

const EMOJI = {
  shield: '⛨',
  compress: '⊟',
  waiting: '◷',
  warning: '⚠︎',
  yes: '✓',
  no: '✗',
  forever: '∞',
  timeout: '⌁',
  lock: '⛓',
  search: '⌕',
  download: '↓',
  play: '▶',
  diamond: '◈',
};

function brandEmbed(embed, client) {
  if (client?.user && !embed.data?.author) {
    embed.setAuthor({
      name: 'Vritra',
      iconURL: client.user.displayAvatarURL({ size: 64 })
    });
  }
  return embed;
}

function successEmbed({ title, description, color = COLORS.blurple, thumbnail, fields, footer, timestamp, client } = {}) {
  const embed = new EmbedBuilder().setColor(color);
  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  if (thumbnail) embed.setThumbnail(thumbnail);
  if (fields) embed.addFields(fields);
  if (footer) embed.setFooter(footer);
  if (timestamp) embed.setTimestamp();
  return brandEmbed(embed, client);
}

function errorEmbed(title, description, client) {
  return new EmbedBuilder()
    .setColor(COLORS.red)
    .setDescription(`✕ **${title}**\n${description}`);
}

async function sendError(message, title, description) {
  const client = message.client;
  const msg = await message.reply({ embeds: [errorEmbed(title, description, client)], allowedMentions: { repliedUser: false } });
  return msg;
}

async function sendUsage(message, syntax, example) {
  const client = message.client;
  const desc = `**Syntax:** \`${syntax}\`${example ? `\n**Example:** \`${example}\`` : ''}`;
  const msg = await message.reply({ embeds: [brandEmbed(new EmbedBuilder().setColor(COLORS.red).setDescription(`✕ **Invalid Usage**\n${desc}`), client)], allowedMentions: { repliedUser: false } });
  return msg;
}

async function sendAction(message, text, emoji = '✅') {
  const embed = new EmbedBuilder()
    .setColor(COLORS.darkGray)
    .setDescription(`${emoji} ${message.author}: ${text}`);
  return message.reply({ embeds: [embed], allowedMentions: { parse: [], repliedUser: false } });
}

function avatarURL(user) {
  return user.displayAvatarURL({ dynamic: true, size: 64 });
}

module.exports = {
  COLORS,
  EMOJI,
  brandEmbed,
  successEmbed,
  errorEmbed,
  sendError,
  sendUsage,
  sendAction,
  avatarURL,
};
