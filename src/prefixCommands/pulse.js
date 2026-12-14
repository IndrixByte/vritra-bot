module.exports = {
  name: 'pulse',
  aliases: [],
  description: 'Show bot ping, uptime, and memory usage',
  execute(message, args, client) {
    const wsPing = client.ws.ping;
    const uptime = process.uptime();
    const memory = process.memoryUsage();

    const formatUptime = (seconds) => {
      const days = Math.floor(seconds / 86400);
      const hours = Math.floor((seconds % 86400) / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      const secs = Math.floor(seconds % 60);
      return `${days}d ${hours}h ${minutes}m ${secs}s`;
    };

    const formatMemory = (bytes) => {
      return (bytes / 1024 / 1024).toFixed(2) + ' MB';
    };

    const embed = {
      title: '◈ Bot Pulse',
      color: 0x00ff00,
      fields: [
        { name: 'WebSocket Ping', value: `${wsPing}ms`, inline: true },
        { name: 'Uptime', value: formatUptime(uptime), inline: true },
        { name: 'Heap Used', value: formatMemory(memory.heapUsed), inline: true },
        { name: 'Heap Total', value: formatMemory(memory.heapTotal), inline: true },
        { name: 'RSS', value: formatMemory(memory.rss), inline: true },
        { name: 'External', value: formatMemory(memory.external), inline: true }
      ],
      timestamp: new Date().toISOString()
    };

    if (client?.user && !embed.author) {
      embed.author = { name: 'Vritra', icon_url: client.user.displayAvatarURL({ size: 64 }) };
    }

    message.reply({ embeds: [embed] }).catch(() => {});
  }
};