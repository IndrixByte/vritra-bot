const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

module.exports = {
  name: 'serverlist',
  aliases: [],
  description: 'List all servers the bot is in (Owner only)',
  execute(message, args, client) {
    const ownerId = process.env.OWNER_ID || client.application?.owner?.id;
    if (message.author.id !== ownerId) {
      return message.reply('This command is restricted to the bot owner.').catch(() => {});
    }

    const guilds = client.guilds.cache.map(guild => ({
      name: guild.name,
      id: guild.id,
      members: guild.memberCount,
      owner: guild.ownerId
    }));

    if (guilds.length === 0) {
      return message.reply('The bot is not in any servers.').catch(() => {});
    }

    const chunks = [];
    for (let i = 0; i < guilds.length; i += 10) {
      chunks.push(guilds.slice(i, i + 10));
    }

    const embeds = chunks.map((chunk, index) => 
      brandEmbed(new EmbedBuilder()
        .setTitle(`⌵ Server List (Page ${index + 1}/${chunks.length})`)
        .setColor(0x0099ff)
        .setDescription(chunk.map(g => `**${g.name}** (${g.id}) - ${g.members} members`).join('\n'))
        .setFooter({ text: `Total: ${guilds.length} servers` }), client)
    );

    for (const embed of embeds) {
      message.reply({ embeds: [embed] }).catch(() => {});
    }
  }
};