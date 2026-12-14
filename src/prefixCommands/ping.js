const { COLORS, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

module.exports = {
  name: 'ping',
  aliases: [],
  description: 'Check bot latency',
  execute(message, args, client) {
    const ws = client.ws.ping;
    message.reply('Pinging...').then(sent => {
      const roundtrip = sent.createdTimestamp - message.createdTimestamp;
      const embed = new EmbedBuilder()
        .setDescription(`> **WebSocket:** ${ws}ms | **Roundtrip:** ${roundtrip}ms`)
        .setColor(COLORS.blurple);
      sent.edit({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }).catch(() => {});
  }
};
