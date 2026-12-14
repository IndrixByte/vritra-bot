module.exports = {
  name: 'textinserver',
  aliases: [],
  description: 'Send a message to a channel in another server',
  usage: 'textinserver <serverId> <channelId> <message>',
  async execute(message, args, client) {
    const ownerId = process.env.OWNER_ID || client.application?.owner?.id;
    if (message.author.id !== ownerId) {
      return message.reply('This command is restricted to the bot owner.').catch(() => {});
    }

    const serverId = args[0];
    const channelId = args[1];
    const text = args.slice(2).join(' ');

    if (!serverId || !channelId || !text) {
      return message.reply('Usage: `textinserver <serverId> <channelId> <message>`').catch(() => {});
    }

    try {
      const guild = client.guilds.cache.get(serverId);
      if (!guild) {
        return message.reply('Bot is not in that server or server not found.').catch(() => {});
      }

      const channel = guild.channels.cache.get(channelId);
      if (!channel || !channel.isTextBased()) {
        return message.reply('Channel not found or not a text channel.').catch(() => {});
      }

      await channel.send(text);
      message.reply(`✓ Message sent to **${guild.name}** -> **${channel.name}**`).catch(() => {});
    } catch (error) {
      console.error('Text in server error:', error);
      message.reply('Failed to send message.').catch(() => {});
    }
  }
};