module.exports = {
  name: 'leaveserver',
  aliases: [],
  description: 'Leave the current server (Owner only)',
  execute(message, args, client) {
    const ownerId = process.env.OWNER_ID || client.application?.owner?.id;
    if (message.author.id !== ownerId) {
      return message.reply('This command is restricted to the bot owner.').catch(() => {});
    }

    if (!message.guild) {
      return message.reply('This command must be used in a server.').catch(() => {});
    }

    const guild = message.guild;
    guild.leave()
      .then(() => message.author.send(`✓ Left server: ${guild.name} (${guild.id})`))
      .catch(err => {
        console.error('Leave server error:', err);
        message.reply('Failed to leave the server.').catch(() => {});
      });
  }
};