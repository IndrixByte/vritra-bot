const { PermissionFlagsBits } = require('discord.js');

module.exports = {
  name: 'getinvite',
  aliases: [],
  description: 'Generate an invite link for the current channel',
  usage: 'getinvite [maxAge] [maxUses]',
  async execute(message, args, client) {
    if (!message.guild) {
      return message.reply('This command can only be used in a server.').catch(() => {});
    }

    const channel = message.channel;
    if (!channel.isTextBased() || channel.isDMBased()) {
      return message.reply('Cannot create invite for this channel type.').catch(() => {});
    }

    const maxAge = parseInt(args[0]) || 86400; // 24 hours default
    const maxUses = parseInt(args[1]) || 0; // 0 = unlimited

    try {
      const invite = await channel.createInvite({
        maxAge,
        maxUses,
        reason: `Invite created by ${message.author.tag}`
      });

      message.reply(`⌵ Invite created: ${invite.url}\nExpires: ${maxAge === 0 ? 'Never' : `${maxAge}s`}\nMax Uses: ${maxUses === 0 ? 'Unlimited' : maxUses}`).catch(() => {});
    } catch (error) {
      console.error('Create invite error:', error);
      message.reply('Failed to create invite. Make sure I have the CreateInstantInvite permission.').catch(() => {});
    }
  }
};