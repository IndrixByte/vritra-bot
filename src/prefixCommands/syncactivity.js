const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');

const ACTIVITY_FILE = './data/activity.json';

module.exports = {
  name: 'syncactivity',
  aliases: ['activitysync', 'syncact'],
  description: 'Scan recent messages and update activity database',
  permissions: 'Administrator',
  async execute(message, args, client) {
    if (!hasPermission(message, 'Administrator')) {
      return message.reply('You need Administrator permission to use this command.').catch(() => {});
    }

    const guildId = message.guild.id;
    const limit = Math.min(parseInt(args[0]) || 500, 1000);
    const channel = message.mentions.channels.first() || message.channel;

    const statusMsg = await message.reply(`Scanning last ${limit} messages in ${channel}...`).catch(() => {});

    let scanned = 0;
    let updated = 0;
    let errors = 0;

    try {
      const messages = await channel.messages.fetch({ limit });
      
      const activity = readJSON(ACTIVITY_FILE, {});
      if (!activity[guildId]) activity[guildId] = {};
      
      for (const msg of messages.values()) {
        scanned++;
        
        try {
          if (msg.author.bot) continue;
          
          const userId = msg.author.id;
          if (!activity[guildId][userId]) {
            activity[guildId][userId] = { messages: 0, characters: 0, lastActive: 0, channels: {} };
          }
          
          const userActivity = activity[guildId][userId];
          userActivity.messages += 1;
          userActivity.characters += msg.content.length;
          userActivity.lastActive = msg.createdTimestamp;
          
          if (!userActivity.channels[msg.channel.id]) {
            userActivity.channels[msg.channel.id] = 0;
          }
          userActivity.channels[msg.channel.id] += 1;
          
          updated++;
        } catch (error) {
          errors++;
        }
      }
      
      writeJSON(ACTIVITY_FILE, activity);
      
      await statusMsg.edit(
        `Activity sync complete!\n` +
        `Channel: ${channel}\n` +
        `Scanned: ${scanned} messages\n` +
        `Updated: ${updated} user activities\n` +
        `Errors: ${errors}`
      );
    } catch (error) {
      console.error('Syncactivity error:', error);
      await statusMsg.edit('Failed to scan messages. Make sure I have permission to read message history.');
    }
  }
};