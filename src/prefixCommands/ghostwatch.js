const { EmbedBuilder } = require('discord.js');
const messageDeleteEvent = require('../events/messageDelete.js');
const { sendError, brandEmbed } = require('../utils/ui.js');
const { resolveUser } = require('../utils/resolve.js');

module.exports = {
  name: 'ghostwatch',
  aliases: ['gwatch', 'ghostw'],
  description: 'Alert on deleted messages that ping a user',
  usage: 'ghostwatch <@user> | ghostwatch list | ghostwatch remove <@user>',
  async execute(message, args, client) {
    if (!message.guild) return;
    
    const subcommand = args[0]?.toLowerCase();
    
    if (!subcommand || subcommand === 'list') {
      const watches = messageDeleteEvent.getGhostWatches(message.guild.id, message.author.id);
      
      if (watches.length === 0) {
        return message.reply('You are not watching any users. Use `\'ghostwatch @user` to start watching.').catch(() => {});
      }
      
      const embed = new EmbedBuilder()
        .setTitle('⌁ Your Ghost Watches')
        .setColor(0xff69b4)
        .setDescription(watches.map(id => `<@${id}> (\`${id}\`)`).join('\n'))
        ;
      
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }
    
    if (subcommand === 'remove' || subcommand === 'delete' || subcommand === 'stop') {
      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) return sendError(message, 'Invalid Usage', 'Please specify a user to stop watching.');
      
      const removed = messageDeleteEvent.removeGhostWatch(message.guild.id, message.author.id, target.id);
      if (removed) {
        return sendError(message, 'Stopped Watching', `Stopped watching ${target.tag} for ghost pings.`);
      } else {
        return sendError(message, 'Not Found', 'You were not watching that user.');
      }
    }
    
    const target = await resolveUser(client, message.guild, args[0]);
    if (!target) return sendError(message, 'Invalid Usage', 'Please specify a user to watch for ghost pings.');
    
    if (target.id === message.author.id) {
      return sendError(message, 'Invalid Target', 'You cannot watch yourself.');
    }
    
    if (target.bot) {
      return sendError(message, 'Invalid Target', 'You cannot watch bots.');
    }
    
    messageDeleteEvent.addGhostWatch(message.guild.id, message.author.id, target.id);
    
    return sendError(message, 'Now Watching', `Now watching **${target.tag}** for ghost pings. You'll receive a DM when a message pinging them is deleted.`);
  }
};