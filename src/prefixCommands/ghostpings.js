const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');
const messageDeleteEvent = require('../events/messageDelete.js');

module.exports = {
  name: 'ghostpings',
  aliases: ['gp', 'ghostping'],
  description: 'Show recently deleted messages that mentioned users',
  usage: 'ghostpings [count]',
  async execute(message, args, client) {
    if (!message.guild) return;
    
    const count = Math.min(parseInt(args[0]) || 10, 25);
    const pings = messageDeleteEvent.getGhostPings(message.guild.id, count);
    
    if (pings.length === 0) {
      return message.reply('No ghost pings recorded recently.').catch(() => {});
    }
    
    const embed = new EmbedBuilder()
      .setTitle('⌁ Recent Ghost Pings')
      .setColor(0x5865f2)
      ;
    
    for (let i = 0; i < pings.length; i++) {
      const ping = pings[i];
      const timeAgo = Math.floor((Date.now() - ping.timestamp) / 1000);
      const timeStr = timeAgo < 60 ? `${timeAgo}s ago` : timeAgo < 3600 ? `${Math.floor(timeAgo / 60)}m ago` : `${Math.floor(timeAgo / 3600)}h ago`;
      
      const mentionedUsers = ping.mentionedUsers.map(u => `<@${u.id}>`).join(', ') || 'None';
      const mentionedRoles = ping.mentionedRoles.map(r => `<@&${r.id}>`).join(', ') || 'None';
      
      embed.addFields({
        name: `#${i + 1} ${ping.authorTag} • ${timeStr}`,
        value: `**Channel:** <#${ping.channelId}>\n**Mentions:** ${mentionedUsers}${mentionedRoles !== 'None' ? ` | Roles: ${mentionedRoles}` : ''}\n**Content:** ${ping.content.slice(0, 500) || '*No content*'}`,
        inline: false
      });
    }
    
    embed.setFooter({ text: `Showing ${pings.length} of ${messageDeleteEvent.ghostPings.get(message.guild.id)?.length || pings.length} total` });
    
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};