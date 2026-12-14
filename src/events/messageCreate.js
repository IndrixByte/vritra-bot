const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EmbedBuilder } = require('discord.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const automodService = require('../services/automodService.js');
const scamGuardService = require('../services/scamGuardService.js');
const protectCommand = require('../prefixCommands/protect.js');
const afkService = require('../services/afkService.js');
const filterService = require('../services/filterService.js');

const PREFIX = '\'';
console.log('[BOT] Active Prefix:', PREFIX);
const DNR_PATH = './data/dnr.json';
const DISABLED_PATH = './data/disabled.json';
const GHOSTWATCH_PATH = './data/ghostwatch.json';
const ALIASES_PATH = './data/aliases.json';
const ABSOLUTES_PATH = './data/absolutes.json';

const claimOwnerFailures = new Map();
const pingCooldowns = new Map();
const PING_COOLDOWN_MS = 25000;

let prefixCommands = new Map();

function getPrefix(content) {
  return content.startsWith(PREFIX) ? PREFIX : '';
}

function loadPrefixCommands(client) {
  if (client?.prefixCommands && client.prefixCommands.size > 0) {
    prefixCommands = client.prefixCommands;
    return;
  }
  const commandsPath = path.join(__dirname, '../prefixCommands');
  if (!fs.existsSync(commandsPath)) return;

  const files = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
  for (const file of files) {
    try {
      const command = require(path.join(commandsPath, file));
      if (command.name) {
        prefixCommands.set(command.name, command);
        if (command.aliases) {
          for (const alias of command.aliases) {
            prefixCommands.set(alias, command);
          }
        }
      }
    } catch (error) {
      console.error(`Failed to load command ${file}:`, error);
    }
  }
}

function isURL(string) {
  try {
    new URL(string);
    return true;
  } catch {
    return false;
  }
}

async function checkDNR(message) {
  const dnrData = readJSON('./data/dnr.json', {});
  const guildDNR = dnrData[message.guild.id];
  if (!guildDNR) return null;

  const info = guildDNR[message.author.id];
  if (!info) return null;

  const isMentioned = message.mentions.users.has(info.addedBy);
  let isReplied = message.mentions.repliedUser?.id === info.addedBy;

  if (!isReplied && message.reference?.messageId) {
    const refMsg = await message.fetchReference().catch(() => null);
    if (refMsg?.author?.id === info.addedBy) {
      isReplied = true;
    }
  }

  if (isMentioned || isReplied) {
    const targetUser = message.client.users.cache.get(info.addedBy)
      || await message.client.users.fetch(info.addedBy).catch(() => null);
    return targetUser ? targetUser.tag : `User (${info.addedBy})`;
  }

  return null;
}

async function handleReactTriggers(message, client) {
  const reactData = readJSON('./data/reacts.json', {});
  const guildReacts = reactData[message.guild.id] || {};
  
  for (const [keyword, emojis] of Object.entries(guildReacts)) {
    if (message.content.toLowerCase().includes(keyword.toLowerCase())) {
      for (const emoji of emojis) {
        try {
          await message.react(emoji);
        } catch (error) {
          console.error('React trigger error:', error);
        }
      }
    }
  }
}

async function handleAutomod(message, client) {
  if (!message.guild || message.author.bot) return;

  if (!automodService.isEnabled(message.guild.id)) return;

  // Chat spam uses the dedicated escalating timeout ladder (handles its own
  // skip checks, notice, and mod-log entry).
  if (await automodService.handleSpam(message)) return;

  if (automodService.isWhitelisted(message.guild.id, message.author.id)) return;

  if (message.member?.permissions.has('Administrator')) return;

  let violation = null;
  let reason = '';

  if (automodService.checkDuplicate(message)) {
    violation = 'duplicate';
    reason = 'Duplicate messages (3 identical messages)';
  } else if (automodService.checkInvites(message)) {
    violation = 'invite';
    reason = 'Discord invite link detected';
  } else if (automodService.checkBadWords(message)) {
    violation = 'badword';
    reason = 'Prohibited word detected';
  }
  
  if (violation) {
    try {
      await message.delete();
      
      const timedOut = await automodService.applyTimeout(message, `[Automod] ${reason}`);
      
      const logChannel = message.guild.channels.cache.find(c => c.name === 'mod-log' || c.name === 'audit-log');
      if (logChannel) {
        const { EmbedBuilder } = require('discord.js');
        const embed = new EmbedBuilder()
          .setTitle('Automod Action')
          .setColor(0xa83232)
          .addFields(
            { name: 'User', value: `${message.author.tag} (${message.author.id})`, inline: true },
            { name: 'Channel', value: `${message.channel}`, inline: true },
            { name: 'Violation', value: violation, inline: true },
            { name: 'Reason', value: reason, inline: true },
            { name: 'Timeout Applied', value: timedOut ? 'Yes' : 'No', inline: true }
          )
          .setTimestamp();
        await logChannel.send({ embeds: [embed] }).catch(() => {});
      }
    } catch (error) {
      console.error('Automod action error:', error);
    }
  }
}

function isCommandDisabled(guildId, commandName) {
  const disabledData = readJSON('./data/disabled.json', {});
  const guildDisabled = disabledData[guildId] || [];
  return guildDisabled.includes(commandName);
}

async function handleAliases(message, client) {
  const aliasesData = readJSON(ALIASES_PATH, {});
  const guildAliases = aliasesData[message.guild.id] || {};
  
  const _p = getPrefix(message.content); if (!_p) return false;
  const content = message.content.slice(_p.length).trim();
  const firstWord = content.split(/ +/)[0]?.toLowerCase();
  
  if (firstWord && guildAliases[firstWord]) {
    const expandedCommand = guildAliases[firstWord];
    const expandedContent = _p + expandedCommand + content.slice(firstWord.length);
    
    const args = expandedContent.slice(_p.length).trim().split(/ +/);
    const commandName = args.shift().toLowerCase();
    
    const command = prefixCommands.get(commandName);
    if (command) {
      if (isCommandDisabled(message.guild.id, commandName)) {
        return message.reply('This command is disabled in this server.').then(m => setTimeout(() => m.delete().catch(() => {}), 5000)).catch(() => {});
      }
      
      if (command.permissions && !hasPermission(message, command.permissions)) {
        return message.reply('You do not have permission to use this command.').catch(() => {});
      }
      
      try {
        await command.execute(message, args, client);
      } catch (error) {
        console.error(`Error executing alias ${commandName}:`, error);
        message.reply('There was an error executing that command.').catch(() => {});
      }
      return true;
    }
  }
  return false;
}

async function handleGhostWatch(message) {
  if (!message.guild) return;
  
  const ghostwatchData = readJSON(GHOSTWATCH_PATH, {});
  const guildData = ghostwatchData[message.guild.id] || {};
  
  const mentionedUserIds = message.mentions.users.map(u => u.id);
  const mentionedRoleIds = message.mentions.roles.map(r => r.id);
  
  for (const [targetId, watchers] of Object.entries(guildData)) {
    const isTargetMentioned = mentionedUserIds.includes(targetId);
    const isTargetRoleMentioned = mentionedRoleIds.some(roleId => {
      const targetMember = message.guild.members.cache.get(targetId);
      return targetMember?.roles.cache.has(roleId);
    });
    
    if (isTargetMentioned || isTargetRoleMentioned) {
      for (const watcherId of watchers) {
        if (watcherId === message.author.id) continue;
        
        try {
          const watcher = await message.client.users.fetch(watcherId);
          if (watcher) {
            const { EmbedBuilder } = require('discord.js');
            const embed = new EmbedBuilder()
              .setTitle('👻 Ghost Ping Alert')
              .setColor(0xffaa00)
              .addFields(
                { name: 'Target', value: `<@${targetId}>`, inline: true },
                { name: 'Author', value: `${message.author.tag}`, inline: true },
                { name: 'Channel', value: `${message.channel}`, inline: true },
                { name: 'Content', value: message.content.slice(0, 1024) || '*No content*' }
              )
              .setTimestamp();
            await watcher.send({ embeds: [embed] }).catch(() => {});
          }
        } catch (error) {
          console.error('Ghostwatch DM error:', error);
        }
      }
    }
  }
}

async function handleMessageLinkQuote(message) {
  if (!message.guild || message.author.bot) return;
  const cfg = readJSON('./data/quotelink_config.json', {})[message.guild.id];
  if (!cfg || cfg.enabled !== true) return;

  const match = message.content.match(/https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/i);
  if (!match) return;

  const [, guildId, channelId, messageId] = match;
  if (guildId !== message.guild.id) return;

  const targetChannel = message.guild.channels.cache.get(channelId);
  if (!targetChannel || !targetChannel.isTextBased()) return;

  // Crucial security check: never leak messages from channels the sender cannot view
  const perms = targetChannel.permissionsFor(message.member);
  if (!perms || !perms.has('ViewChannel') || !perms.has('ReadMessageHistory')) return;

  const quoted = await targetChannel.messages.fetch(messageId).catch(() => null);
  if (!quoted || (!quoted.content && quoted.attachments.size === 0)) return;

  const embed = new EmbedBuilder()
    .setAuthor({
      name: `${quoted.author.tag} in #${targetChannel.name}`,
      iconURL: quoted.author.displayAvatarURL({ dynamic: true, size: 64 })
    })
    .setDescription((quoted.content || '*[Attachment]*').slice(0, 2000))
    .setColor(0x5865f2)
    .setTimestamp(quoted.createdTimestamp)
    .setFooter({ text: `Quoted by ${message.author.tag}` });

  const firstImg = quoted.attachments.find(a => a.contentType?.startsWith('image/'));
  if (firstImg) embed.setImage(firstImg.url);

  await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => {});
}

const AFK_REPLY_COOLDOWN = new Map();
const AFK_REPLY_COOLDOWN_MS = 25000;

async function handleAfk(message, client) {
  if (!message.guild || message.author.bot) return;

  const guildId = message.guild.id;
  const authorId = message.author.id;

  // Check if this is an AFK command (any subcommand)
  const content = message.content.trim();
  const isAfkCommand = content.startsWith("'afk ");

  const authorAfk = afkService.getAFK(guildId, authorId);
  if (authorAfk && !isAfkCommand && message.id !== authorAfk.triggerMessageId) {
    const clearedAfk = afkService.clearAFK(guildId, authorId);
    if (clearedAfk) {
      const durationText = afkService.formatDuration(Date.now() - clearedAfk.since);
      const { EmbedBuilder } = require('discord.js');
      const embed = new EmbedBuilder()
        .setColor(0x2B2D31)
        .setDescription(`💤 ${message.author}: Welcome back! You were AFK for **${durationText}**`);
      await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } })
        .then(m => setTimeout(() => m.delete().catch(() => {}), 8000))
        .catch(() => {});
    }
  }

  const mentionedAfkUsers = [];
  for (const [mentionedId, mentionedUser] of message.mentions.users) {
    if (mentionedId === authorId) continue;
    const afk = afkService.getAFK(guildId, mentionedId);
    if (afk) {
      mentionedAfkUsers.push({ userId: mentionedId, user: mentionedUser, afk });
    }
  }

  if (message.reference?.messageId) {
    try {
      const refMsg = await message.fetchReference().catch(() => null);
      if (refMsg?.author && !refMsg.author.bot && refMsg.author.id !== authorId) {
        const afk = afkService.getAFK(guildId, refMsg.author.id);
        if (afk && !mentionedAfkUsers.some(m => m.userId === refMsg.author.id)) {
          mentionedAfkUsers.push({ userId: refMsg.author.id, user: refMsg.author, afk });
        }
      }
    } catch {}
  }

  for (const { userId, user, afk } of mentionedAfkUsers) {
    const cooldownKey = `${authorId}-${userId}`;
    const lastReply = AFK_REPLY_COOLDOWN.get(cooldownKey) || 0;
    if (Date.now() - lastReply < AFK_REPLY_COOLDOWN_MS) continue;
    AFK_REPLY_COOLDOWN.set(cooldownKey, Date.now());

    afkService.addMention(guildId, userId, authorId, message.author.tag, message.content, message.url);

    const perUserMood = afkService.getMood(guildId, userId, authorId);
    const overallMood = afkService.getDefaultMood(guildId, userId);
    const mood = perUserMood || overallMood;
    const durationText = afkService.formatDuration(Date.now() - afk.since);

    const { EmbedBuilder } = require('discord.js');
    let embed;

    const targetMember = message.guild.members.cache.get(userId);
    const targetDisplayName = targetMember?.displayName || user.username;
    const reasonText = afk.reason ? ` · ${afk.reason}` : '';

    let replyText = `They'll see your ping when they're back.`;

    if (mood) {
      const targetKeyResolved = perUserMood ? authorId : 'default';
      const queuedReply = afkService.popQueuedMoodReply(guildId, userId, authorId);

      if (queuedReply) {
        replyText = queuedReply;
        embed = new EmbedBuilder()
          .setColor(0x2B2D31)
          .setAuthor({
            name: `${targetDisplayName} is AFK${reasonText} (${durationText})`,
            iconURL: user.displayAvatarURL({ size: 64 })
          })
          .setDescription(`**${queuedReply}**`);
      } else {
        replyText = afk.reason ? `Currently away — **${afk.reason}**` : "They'll see your ping when they're back.";
        embed = new EmbedBuilder()
          .setColor(0x2B2D31)
          .setAuthor({
            name: `${targetDisplayName} is AFK${reasonText} (${durationText})`,
            iconURL: user.displayAvatarURL({ size: 64 })
          })
          .setDescription(replyText);

        if (!afkService.isPrefetchInCooldown(`${guildId}:${userId}:${targetKeyResolved}`)) {
          setTimeout(() => {
            const moods = afkService.getAllMoods(guildId, userId);
            const defaultMood = afkService.getDefaultMood(guildId, userId);
            afkService.prefetchMoodReplies(guildId, userId, { reason: afk.reason, moods, defaultMood, client });
          }, 0);
        }
      }
    } else {
      embed = new EmbedBuilder()
        .setColor(0x2B2D31)
        .setAuthor({
          name: `${targetDisplayName} is AFK${reasonText} (${durationText})`,
          iconURL: user.displayAvatarURL({ size: 64 })
        })
        .setDescription(`They'll see your ping when they're back.`);
    }

    const sent = await message.reply({ embeds: [embed], allowedMentions: { repliedUser: false } }).catch(() => null);
    if (sent) {
      const deleteMs = replyText.length > 90 ? 15000 : 10000;
      setTimeout(() => sent.delete().catch(() => {}), deleteMs);
    }
  }
}

module.exports = {
  name: 'messageCreate',
  loadPrefixCommands,
  async execute(message, client) {
    if (message.author.bot) return;

    const activityService = require('../services/activityService.js');

    if (!message.guild) {
      // Hidden DM-only owner recovery
      if (!message.content.startsWith("'claimowner ")) return;
      const secret = message.content.slice("'claimowner ".length).trim();
      const key = process.env.OWNER_RECOVERY_KEY;
      const uid = message.author.id;
      const now = Date.now();
      let rec = claimOwnerFailures.get(uid);
      if (rec) {
        if (now > rec.resetAt) {
          rec = { count: 0, resetAt: now + 3600000 };
        } else if (rec.count >= 3) {
          return;
        }
      }
      if (!rec) {
        rec = { count: 0, resetAt: now + 3600000 };
      }
      let valid = false;
      if (key && secret) {
        const a = Buffer.from(secret);
        const b = Buffer.from(key);
        if (a.length === b.length) {
          try { valid = crypto.timingSafeEqual(a, b); } catch { valid = false; }
        }
      }
      if (!valid) {
        rec.count++;
        claimOwnerFailures.set(uid, rec);
        return;
      }
      const data = readJSON('./data/absolutes.json', []);
      const list = Array.isArray(data) ? data : (data.ids || data.owners || data.absolutes || []);
      if (!list.map(String).includes(String(uid))) {
        list.push(String(uid));
        try { writeJSON('./data/absolutes.json', Array.isArray(data) ? list : { ids: list }); } catch {}
      }
      await message.author.send('\u2713 Owner authority granted.').catch(() => {});
      return;
    }

    // Guild message - track XP
    activityService.addXP(message.author.id, message.guild.id);

    const crypto = require('crypto');
    const { readJSON, writeJSON } = require('../utils/storage.js');

    // If claimowner typed in a server channel, delete silently
    if (message.content.startsWith("'claimowner")) {
      message.delete().catch(() => {});
      return;
    }

    const dnrTarget = await checkDNR(message);
    if (dnrTarget) {
      try {
        await message.delete();
        const dnrEmbed = new EmbedBuilder()
          .setDescription(`> ⚠︎ **Do Not Reply**
> You cannot reply to or mention **${dnrTarget}**.`)
          .setColor(0x2b2d31);
        const warning = await message.channel.send({ embeds: [dnrEmbed] });
        setTimeout(() => warning.delete().catch(() => {}), 5000);
      } catch (error) {
        console.error('DNR enforcement error:', error);
      }
      return;
    }

    // AFK handling
    await handleAfk(message, client);

    await handleGhostWatch(message);
    handleReactTriggers(message, client);
    const scamBlocked = await scamGuardService.handleMessage(message);
    if (scamBlocked) return;
    await handleAutomod(message, client);

    const filtered = await filterService.checkMessage(message);
    if (filtered) return;

    if (!message.content.startsWith(PREFIX)) {
      await handleMessageLinkQuote(message);
      return;
    }

    const aliasHandled = await handleAliases(message, client);
    if (aliasHandled) return;

    const rawBody = message.content.slice(PREFIX.length).trim();
    const wsArgs = rawBody.split(/\s+/);
    const firstToken = wsArgs[0]?.toLowerCase();

    if (firstToken && (firstToken.startsWith('http://') || firstToken.startsWith('https://'))) {
      const mp4Command = prefixCommands.get('mp4');
      if (mp4Command) {
        await mp4Command.execute(message, wsArgs, client);
        return;
      }
    }

    if (firstToken === 'mp4' || firstToken === 'ytdl' || firstToken === 'download') {
      const mp4Command = prefixCommands.get('mp4');
      if (mp4Command) {
        await mp4Command.execute(message, wsArgs.slice(1), client);
        return;
      }
    }

    const args = rawBody.split(/ +/);
    const commandName = args[0]?.toLowerCase();

    if (commandName === 'protected' && args[1]?.toLowerCase() === 'users') {
      try { await protectCommand.listProtected(message); } catch (e) { console.error(e); }
      return;
    }

    const command = prefixCommands.get(commandName);
    if (!command) {
      return;
    }

    const { isGloballyDisabled, isGuildDisabled } = require('../utils/commandToggle.js');
    const { isOwner } = require('../utils/owner.js');
    const { sendError } = require('../utils/ui.js');
    if (isGloballyDisabled(command.name)) return;
    if (message.guild && isGuildDisabled(message.guild.id, message.channel.id, command.name) && !isOwner(message.author.id)) {
      return sendError(message, 'Command Disabled', `\\\`${command.name}\\\` is disabled here.`);
    }

    if (command.permissions && !hasPermission(message, command.permissions)) {
      return message.reply('You do not have permission to use this command.').catch(() => {});
    }

    try {
      await command.execute(message, args.slice(1), client, commandName);
    } catch (error) {
      console.error(`Error executing ${commandName}:`, error);
      message.reply('There was an error executing that command.').catch(() => {});
    }
  }
};