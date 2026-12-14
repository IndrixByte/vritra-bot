const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const ALIASES_PATH = './data/aliases.json';

function getAliases() {
  return readJSON(ALIASES_PATH, {});
}

function saveAliases(data) {
  writeJSON(ALIASES_PATH, data);
}

module.exports = {
  name: 'alias',
  aliases: ['aliases'],
  description: 'Manage custom command aliases',
  usage: 'alias <add|remove|list> [name] [command]',
  async execute(message, args, client) {
    if (!message.guild) return;
    
    const subcommand = args[0]?.toLowerCase();
    const aliases = getAliases();
    const guildAliases = aliases[message.guild.id] || {};
    
    if (!subcommand || subcommand === 'list') {
      const entries = Object.entries(guildAliases);
      
      if (entries.length === 0) {
        return message.reply('No custom aliases set for this server.').catch(() => {});
      }
      
      const embed = new EmbedBuilder()
        .setTitle('⌵ Custom Aliases')
        .setColor(0x5865f2)
        .setDescription(entries.map(([name, cmd]) => `\`${name}\` → \`${cmd}\``).join('\n'))
        ;
      
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }
    
    if (subcommand === 'add' || subcommand === 'create' || subcommand === 'set') {
      const name = args[1];
      const command = args.slice(2).join(' ');
      
      if (!name || !command) {
        return message.reply('Usage: `\'alias add <name> <command>`\nExample: `\'alias add av avatar`').catch(() => {});
      }
      
      if (name.length > 20) {
        return message.reply('Alias name must be 20 characters or less.').catch(() => {});
      }
      
      if (command.length > 500) {
        return message.reply('Command must be 500 characters or less.').catch(() => {});
      }
      
      const reserved = ['help', 'ping', 'alias', 'antinuke', 'ai', 'soulmate', 'ghostpings', 'ghostwatch'];
      if (reserved.includes(name.toLowerCase())) {
        return message.reply('That name is reserved and cannot be used as an alias.').catch(() => {});
      }
      
      guildAliases[name.toLowerCase()] = command;
      aliases[message.guild.id] = guildAliases;
      saveAliases(aliases);
      
      return message.reply(`✓ Alias created: \`${name}\` → \`${command}\``).catch(() => {});
    }
    
    if (subcommand === 'remove' || subcommand === 'delete' || subcommand === 'rm') {
      const name = args[1];
      
      if (!name) {
        return message.reply('Usage: `\'alias remove <name>`').catch(() => {});
      }
      
      if (!guildAliases[name.toLowerCase()]) {
        return message.reply('That alias does not exist.').catch(() => {});
      }
      
      delete guildAliases[name.toLowerCase()];
      aliases[message.guild.id] = guildAliases;
      saveAliases(aliases);
      
      return message.reply(`✓ Alias \`${name}\` removed.`).catch(() => {});
    }
    
    return message.reply('Usage: `\'alias add <name> <command>` | `\'alias remove <name>` | `\'alias list`').catch(() => {});
  },
  getAliases,
  resolveAlias: (guildId, name) => {
    const aliases = getAliases();
    return aliases[guildId]?.[name.toLowerCase()];
  }
};