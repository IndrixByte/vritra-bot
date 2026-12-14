process.on('unhandledRejection', (reason, promise) => { console.error('[UNHANDLED REJECTION]', reason); });
process.on('uncaughtException', (err) => { console.error('[UNCAUGHT EXCEPTION]', err); });
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, GatewayIntentBits, Collection } = require('discord.js');
const { readJSON, writeJSON } = require('./utils/storage.js');
const { startScheduler } = require('./services/schedulerService.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildModeration
  ]
});

client.prefixCommands = new Collection();
client.cooldowns = new Collection();

function loadCommands() {
  const commandsPath = path.join(__dirname, 'prefixCommands');
  if (!fs.existsSync(commandsPath)) return;

  const files = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
  
  for (const file of files) {
    try {
      const command = require(path.join(commandsPath, file));
      if (command.name) {
        client.prefixCommands.set(command.name, command);
        if (command.aliases) {
          for (const alias of command.aliases) {
            client.prefixCommands.set(alias, command);
          }
        }
      }
    } catch (error) {
      console.error(`Failed to load command ${file}:`, error);
    }
  }
  
  console.log(`Loaded ${client.prefixCommands.size} prefix command entries`);
}

function loadEvents() {
  const eventsPath = path.join(__dirname, 'events');
  if (!fs.existsSync(eventsPath)) return;

  const files = fs.readdirSync(eventsPath).filter(f => f.endsWith('.js'));
  
  for (const file of files) {
    try {
      const event = require(path.join(eventsPath, file));
      if (event.name && event.execute) {
        if (event.once) {
          client.once(event.name, (...args) => event.execute(...args, client));
        } else {
          client.on(event.name, (...args) => event.execute(...args, client));
        }
      }
    } catch (error) {
      console.error(`Failed to load event ${file}:`, error);
    }
  }
  
  console.log(`Loaded ${files.length} events`);
}

async function fakemodRecovery() {
  const tempRoles = readJSON('./data/temp_roles.json', {});
  const now = Date.now();
  
  for (const guildId of Object.keys(tempRoles)) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    
    const validRoles = [];
    for (const roleData of tempRoles[guildId]) {
      if (roleData.expiresAt && now > roleData.expiresAt) {
        try {
          const member = await guild.members.fetch(roleData.userId);
          const role = guild.roles.cache.get(roleData.roleId);
          if (member && role) {
            await member.roles.remove(role);
          }
        } catch (error) {
          console.error('Fakemod cleanup error:', error);
        }
      } else {
        validRoles.push(roleData);
      }
    }
    tempRoles[guildId] = validRoles;
  }
  
  writeJSON('./data/temp_roles.json', tempRoles);
  console.log('Fakemod recovery completed');
}

client.once('clientReady', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  loadCommands();
  loadEvents();
  const messageCreateEvent = require('./events/messageCreate.js');
  messageCreateEvent.loadPrefixCommands(client);
  await fakemodRecovery();
  startScheduler(client);
});

client.login(process.env.DISCORD_TOKEN);

module.exports = { client };