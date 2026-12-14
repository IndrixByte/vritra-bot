const { isOwner } = require('../utils/owner.js');
const fs = require('fs');
const path = require('path');
const { isGloballyDisabled } = require('../utils/commandToggle.js');
const { sendError, brandEmbed } = require('../utils/ui.js');
const {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');

const EMBED_COLOR = 0x2B2D31;
const PREFIX = "'";
const OWNER_ONLY = new Set(['leaveserver', 'serverlist', 'getinvite', 'vconsole', 'almight', 'syncactivity', 'preview', 'disable', 'enable']);
const TIMEOUT_MS = 90_000;

const COMMANDS_PER_PAGE = 8;


const USAGE_FALLBACKS = {
  jury: 'jury <@user> <reason>',
  ban: 'ban <@user> [reason]',
  jail: 'jail <@user> [duration] [reason]',
  purge: 'purge <amount> [--user @user|--links|--images]',
  nick: 'nick <@user> <name>',
  nickme: 'nickme <name>',
  role: 'role <@user> <@role|name|id>',
  roleinfo: 'roleinfo <@role|name|id>',
  inrole: 'inrole <@role|name|id>',
  deadroles: 'deadroles [purge]',
  automod: 'automod <on|off|<duration>|toggle|timeouts <on|off>|whitelist <add|remove> <@user>|status>',
  vc: 'vc <lock|unlock|kick|mute|unmute> [@user]',
  mp4: 'mp4 <url1> [url2 ... url5]',
  reels: 'reels [tt|ig] <username>',
  fyp: "fyp [tt] [topic]",
  ghostwatch: 'ghostwatch <@user> | ghostwatch list | ghostwatch remove <@user>',
  protect: 'protect <@user|id>',
  unprotect: 'unprotect <@user|id>',
  unjail: 'unjail <@user|id>',
  hardjail: 'hardjail <@user|id> [duration] [reason]',
  jailconfig: 'jailconfig <set @role|show|disable>',
  juryvotes: 'juryvotes [trialId]',
  juryconfig: 'juryconfig <role|timeout|votes|threshold|enable|disable|show>',
  dnr: 'dnr <@user|id> [reason]',
  undnr: 'undnr <@user|id>',
  dnrlist: 'dnrlist',
  dnrhistory: 'dnrhistory <@user|id>',
  unban: 'unban <@user|id>',
  banlist: 'banlist',
  banconfig: 'banconfig <show|deletedays <0-7>|dm <on|off>>',
  voicemod: 'voicemod <mute|unmute|deafen|undeafen|kick> <@user>',
  clearsnipe: 'clearsnipe',
  editsnipe: 'editsnipe [1-10]',
  reactionsnipe: 'reactionsnipe [1-10]',
  snipe: 'snipe [1-10]',
  fakemod: 'fakemod <add|remove|list> <@user> <@role> [duration]',
  antinuke: 'antinuke <on|off|status|limit <count> [sec]|action <strip|kick|ban>|wl @user|unwl @user|log #channel>',
  raidshield: 'raidshield <on|off|status|unlock|limit <count> <sec>|age <days>|action <kick|timeout|alert>>',
  scamguard: 'scamguard <on|off|status|action <timeout|kick|delete>>',
  guard: 'guard <add|remove|clear|list> [args]',
  guardconfig: 'guardconfig <show|threshold <0-1>|action <delete|warn|log>|logchannel <#channel>|disable>',
  vcsetup: 'vcsetup [@role]',
  ghostpings: 'ghostpings [count]',
  selfpurge: 'selfpurge [amount=10]',
  timeout: 'timeout <@user> <duration> [reason]',
  kick: 'kick <@user> [reason]',
  brand: 'brand <@user> <@role>',
  unbrand: 'unbrand <@user>',
  lock: 'lock [#channel] [reason]',
  lockall: 'lockall [reason]',
  unlock: 'unlock [#channel]',
  unlockall: 'unlockall',
  hide: 'hide [#channel] [reason]',
  unhide: 'unhide [#channel]',
  skullboard: 'skullboard <#channel> [threshold]',
  skulls: 'skulls [@user]',
  skullreset: 'skullreset <@user>',
  skullsync: 'skullsync',
  ppanic: 'ppanic',
  ppanicconfig: 'ppanicconfig <on|off|channel|threshold|action>',
  team: 'team <create|join|leave|info|list|delete|rename|invite|kick> [args]',
  teamduel: 'teamduel <@user> <wager>',
  teambattle: 'teambattle <@team> <wager>',
  teamship: 'teamship <@user>',
  teamconfig: 'teamconfig <setting> [value]',
  soulmatch: 'soulmatch [@user1] [@user2]',
  soulmate: 'soulmate <@user>',
  soulmateconfig: 'soulmateconfig <setting> [value]',
  soulmatch: 'soulmatch [@user1] [@user2]',
  steal: 'steal <emoji|sticker> <url|attachment>',
  emoji: 'emoji <url|attachment> [name]',
  sticker: 'sticker <url|attachment> [name]',
  time: 'time <timezone>',
  tz: 'tz <timezone>',
  av: 'av [@user]',
  banner: 'banner [@user]',
  serverav: 'serverav',
  serverbanner: 'serverbanner',
  member: 'member [@user]',
  servertag: 'servertag <tag>',
  textinserver: 'textinserver <query>',
  cohort: 'cohort [@user]',
  apply: 'apply',
  leaderboard: 'leaderboard [global|server]',
  rank: 'rank [@user]',
  ping: 'ping',
  link: 'link <platform> <handle>',
  ai: 'ai <prompt>',
  explain: 'explain <topic>',
  react: 'react <emoji> <messageId>',
  potato: 'potato',
  morph: "morph <chad|stacy|prompt> [@user|reply]",
  eject: 'eject [@user] [impostor|crew]',
  pet: 'pet [@user|image] [fast|slow]',
  wrapped: 'wrapped [@user | ranks [@user]]',
  flirt: 'flirt <@user> [smooth|tease|poetic|chaotic]',
  roast: 'roast <@user>',
  divorce: 'divorce',
  spouse: 'spouse [@user]',
  image: 'image <query>',
  imagefilter: 'imagefilter <filter> [@user]',
  gif: 'gif <query>',
  play: 'play <query>',
  news: 'news',
  pulse: 'pulse',
  dossier: 'dossier <@user>',
  report: 'report <@user> <reason>',
  rollback: 'rollback <@user> [count]',
  fix: 'fix <command>',
  filter: 'filter <add|remove|list|bypass <@role|name|id>|action <delete|timeout [duration]>|user <@user|username|id> <add|remove|list> [phrase]>',
  alias: 'alias <name> <command>',
  disable: 'disable <command>',
  enable: 'enable <command>',
  dmconfig: 'dmconfig <setting> [value]',
  forumlog: 'forumlog <#channel>',
  quotelink: 'quotelink <messageId>',
  quote: 'quote [messageId|messageLink]',
  synactivity: 'syncactivity',
  preview: 'preview <command>',
  leaveserver: 'leaveserver <serverId>',
  serverlist: 'serverlist',
  getinvite: 'getinvite <serverId>',
  vconsole: 'vconsole',
  almight: 'almight',
  afk: "afk [reason] | afk set mood:<emotion> [user:<username>] | afk clear [all|<user>] | afk moods | afk list",
};

const FEATURE_GROUPS = {
  jury: ['jury', 'juryvotes', 'juryconfig'],
  jail: ['jail', 'unjail', 'hardjail', 'jailconfig'],
  snipe: ['snipe', 'editsnipe', 'reactionsnipe', 'clearsnipe'],
  protect: ['protect', 'unprotect'],
  guard: ['guard', 'guardconfig'],
  skullboard: ['skullboard', 'skulls', 'skullreset', 'skullsync'],
  team: ['team', 'teambattle', 'teamduel', 'teamship', 'teamconfig'],
  ban: ['ban', 'unban', 'banlist', 'banconfig'],
  dnr: ['dnr', 'undnr', 'dnrlist', 'dnrhistory'],
  brand: ['brand', 'unbrand'],
  lock: ['lock', 'unlock', 'lockall', 'unlockall'],
  hide: ['hide', 'unhide'],
  ghostwatch: ['ghostwatch', 'ghostpings'],
  ppanic: ['ppanic', 'ppanicconfig'],
  steal: ['steal', 'emoji', 'sticker'],
  time: ['time', 'tz'],
  av: ['av', 'banner', 'serverav', 'serverbanner'],
  automod: ['automod', 'automodconfig'],
  security: ['scamguard', 'raidshield', 'fakemod', 'protect', 'unprotect', 'guard', 'guardconfig', 'antinuke'],
  alias: ['alias', 'disable', 'enable'],
  soulmate: ['soulmate', 'soulmateconfig', 'soulmatch'],
  nick: ['nick', 'nickme'],
  vc: ['vc', 'vcsetup', 'vconsole', 'voicemod'],
  role: ['role', 'roleinfo', 'inrole', 'deadroles', 'rolehistory'],
  rolepersist: ['rolepersist'],
  mp4: ['mp4', 'reels', 'fyp'],
  server: ['serverlist', 'serverav', 'serverbanner', 'servertag', 'textinserver'],
  purge: ['purge', 'selfpurge'],
  modvoice: ['voicemod', 'vc'],
  moderation: ['kick', 'timeout', 'ban', 'unban', 'jail', 'unjail', 'hardjail', 'nick', 'nickme', 'role', 'purge', 'selfpurge', 'rolepersist', 'filter'],
  roleplay: ['kiss', 'slap', 'hug', 'kill', 'marry'],
};

// Commands hidden from category pages and the "Inspect a command..." dropdown
// because they are secondary/related commands of a feature group
// (members[0] is the primary/root command). Owner-only commands are excluded so
// the Owner category is unchanged for owners.
const SECONDARY_COMMANDS = new Set();
for (const group of [
  'ban', 'jail', 'dnr', 'brand', 'lock', 'hide', 'role', 'jury', 'guard',
  'protect', 'modlog', 'ghostwatch', 'skullboard', 'vc', 'snipe', 'team', 'ppanic',
  'soulmate', 'steal', 'time', 'av', 'purge', 'nick', 'modvoice', 'moderation',
  'antinuke', 'raidshield', 'scamguard', 'fakemod', 'automod', 'rolepersist',
  'mp4',
]) {
  for (const name of (FEATURE_GROUPS[group] || []).slice(1)) {
    if (!OWNER_ONLY.has(name)) SECONDARY_COMMANDS.add(name);
  }
}

// Subcommand help cards for multi-subcommand features. Each entry is either an
// inline card (`usage`/`description`/`permissions` provided directly) or a
// reference to a standalone module (`module: '<name>'`). The first entry is the
// default card shown when the base command is inspected (e.g. `'help protect`).
const commandGroups = {
  protect: [
    { id: 'protect', label: 'protect <@user>', usage: "'protect <@user>", example: "'protect @Spite", description: 'Protect a user from moderation actions', permissions: 'Absolute / Permit Only' },
    { id: 'unprotect', label: 'unprotect <@user>', usage: "'unprotect <@user>", description: 'Lift protection from a user', permissions: 'Absolute / Permit Only' },
    { id: 'protected', label: 'protected users', usage: "'protected users", description: 'List all protected users', permissions: 'Everyone' },
    { id: 'permit', label: 'protect permit <@user>', usage: "'protect permit <@user>", description: 'Grant protect permission to a user', permissions: 'Absolute Only' },
    { id: 'unpermit', label: 'protect unpermit <@user>', usage: "'protect unpermit <@user>", description: 'Revoke protect permission from a user', permissions: 'Absolute Only' },
    { id: 'permitlist', label: 'protect permit list', usage: "'protect permit list", description: 'List users with protect permission', permissions: 'Absolute Only' },
  ],
  ban: [
    { id: 'ban', label: 'ban', module: 'ban' },
    { id: 'unban', label: 'unban <@user>', usage: "'unban <@user>", description: 'Remove a ban from a user', permissions: 'Ban Members' },
    { id: 'banlist', label: 'banlist', module: 'banlist' },
    { id: 'banconfig', label: 'banconfig', module: 'banconfig' },
  ],
  antinuke: [
    { id: 'status', label: 'antinuke status', usage: "'an status", description: 'Show the current antinuke configuration', permissions: 'Administrator' },
    { id: 'on', label: 'antinuke on', usage: "'an on", description: 'Enable antinuke protection', permissions: 'Administrator' },
    { id: 'off', label: 'antinuke off', usage: "'an off", description: 'Disable antinuke protection', permissions: 'Administrator' },
    { id: 'limit', label: 'antinuke limit', usage: "'an limit <count> [sec]", description: 'Set the action threshold and time window', permissions: 'Administrator' },
    { id: 'action', label: 'antinuke action', usage: "'an action <strip|kick|ban>", description: 'Set the punishment for antinuke triggers', permissions: 'Administrator' },
    { id: 'wl', label: 'antinuke wl', usage: "'an wl @user", description: 'Add a user to the antinuke whitelist', permissions: 'Administrator' },
    { id: 'unwl', label: 'antinuke unwl', usage: "'an unwl @user", description: 'Remove a user from the antinuke whitelist', permissions: 'Administrator' },
    { id: 'log', label: 'antinuke log', usage: "'an log #channel", description: 'Set the antinuke log channel', permissions: 'Administrator' },
  ],
  raidshield: [
    { id: 'status', label: 'raidshield status', usage: "'raidshield status", description: 'Show raid shield status and lockdown state', permissions: 'Administrator' },
    { id: 'on', label: 'raidshield on', usage: "'raidshield on", description: 'Enable raid shield protection', permissions: 'Administrator' },
    { id: 'off', label: 'raidshield off', usage: "'raidshield off", description: 'Disable raid shield and end any lockdown', permissions: 'Administrator' },
    { id: 'unlock', label: 'raidshield unlock', usage: "'raidshield unlock", description: 'End an active lockdown', permissions: 'Administrator' },
    { id: 'limit', label: 'raidshield limit', usage: "'raidshield limit <count> <sec>", description: 'Set the join-spike threshold and window', permissions: 'Administrator' },
    { id: 'age', label: 'raidshield age', usage: "'raidshield age <days>", description: 'Set the minimum account age to flag', permissions: 'Administrator' },
    { id: 'action', label: 'raidshield action', usage: "'raidshield action <kick|timeout|alert>", description: 'Set the raid punishment', permissions: 'Administrator' },
  ],
  scamguard: [
    { id: 'status', label: 'scamguard status', usage: "'scamguard status", description: 'Show scam guard status', permissions: 'Administrator' },
    { id: 'on', label: 'scamguard on', usage: "'scamguard on", description: 'Enable scam guard protection', permissions: 'Administrator' },
    { id: 'off', label: 'scamguard off', usage: "'scamguard off", description: 'Disable scam guard protection', permissions: 'Administrator' },
    { id: 'action', label: 'scamguard action', usage: "'scamguard action <timeout|kick|delete>", description: 'Set the scam punishment', permissions: 'Administrator' },
  ],
  fakemod: [
    { id: 'add', label: 'fakemod add', usage: "'fakemod add @user @role [duration]", description: 'Grant a temporary moderation role', permissions: 'Administrator' },
    { id: 'remove', label: 'fakemod remove', usage: "'fakemod remove @user @role", description: 'Remove a temporary moderation role', permissions: 'Administrator' },
    { id: 'list', label: 'fakemod list', usage: "'fakemod list", description: 'List temporary role assignments', permissions: 'Administrator' },
  ],
  guard: [
    { id: 'list', label: 'guard', usage: "'guard", description: 'List configured image guards', permissions: 'Manage Server' },
    { id: 'add', label: 'guard add', usage: "'guard add <image-url> [reason]", description: 'Add an image to the guard list', permissions: 'Manage Server' },
    { id: 'remove', label: 'guard remove', usage: "'guard remove <id>", description: 'Remove a guard by its id', permissions: 'Manage Server' },
    { id: 'clear', label: 'guard clear', usage: "'guard clear", description: 'Clear the entire guard list', permissions: 'Manage Server' },
    { id: 'guardconfig', label: 'guardconfig', module: 'guardconfig' },
  ],
  dnr: [
    { id: 'dnr', label: 'dnr', module: 'dnr' },
    { id: 'undnr', label: 'undnr', module: 'undnr' },
    { id: 'dnrlist', label: 'dnrlist', module: 'dnrlist' },
    { id: 'dnrhistory', label: 'dnrhistory', module: 'dnrhistory' },
  ],
  jail: [
    { id: 'jail', label: 'jail', module: 'jail' },
    { id: 'unjail', label: 'unjail', module: 'unjail' },
    { id: 'hardjail', label: 'hardjail', module: 'hardjail' },
    { id: 'jailconfig', label: 'jailconfig', module: 'jailconfig' },
  ],
  jury: [
    { id: 'jury', label: 'jury', module: 'jury' },
    { id: 'juryvotes', label: 'juryvotes', module: 'juryvotes', permissions: 'Administrator' },
    { id: 'juryconfig', label: 'juryconfig', module: 'juryconfig' },
  ],
  snipe: [
    { id: 'snipe', label: 'snipe', module: 'snipe' },
    { id: 'editsnipe', label: 'editsnipe', module: 'editsnipe' },
    { id: 'reactionsnipe', label: 'reactionsnipe', module: 'reactionsnipe' },
    { id: 'clearsnipe', label: 'clearsnipe', module: 'clearsnipe' },
  ],
  purge: [
    { id: 'purge', label: 'purge <amount>', usage: "'purge <amount>", description: 'Delete the last N messages (default 100, max 100)', permissions: 'Manage Messages' },
    { id: 'purge_user', label: 'purge --user @user [amount]', usage: "'purge --user @user [amount]", description: 'Delete messages from a specific user', permissions: 'Manage Messages' },
    { id: 'purge_links', label: 'purge --links [amount]', usage: "'purge --links [amount]", description: 'Delete messages containing links', permissions: 'Manage Messages' },
    { id: 'purge_images', label: 'purge --images [amount]', usage: "'purge --images [amount]", description: 'Delete messages with images/attachments', permissions: 'Manage Messages' },
    { id: 'selfpurge', label: 'selfpurge <amount>', module: 'selfpurge' },
  ],
  nick: [
    { id: 'nick', label: 'nick <@user> <name>', usage: "'nick <@user> <name>", description: "Change a user's nickname (omit the name to reset it)", permissions: 'Manage Nicknames' },
    { id: 'nickme', label: 'nickme <name>', module: 'nickme' },
  ],
  role: [
    { id: 'role', label: 'role <@user> <@role|name|id>', usage: "'role <@user> <@role|name|id>[,...]", description: 'Add or remove roles from a user (comma-separated)', permissions: 'Manage Roles' },
    { id: 'roleinfo', label: 'roleinfo <@role|name|id>', module: 'roleinfo' },
    { id: 'inrole', label: 'inrole <@role|name|id>', module: 'inrole' },
    { id: 'deadroles', label: 'deadroles [purge]', module: 'deadroles' },
  ],
  rolepersist: [
    { id: 'status', label: 'rolepersist status', usage: "'rolepersist status", description: 'Show role persist configuration for this server', permissions: 'Manage Roles' },
    { id: 'on', label: 'rolepersist on', usage: "'rolepersist on", description: 'Enable role persist on rejoin', permissions: 'Manage Roles' },
    { id: 'off', label: 'rolepersist off', usage: "'rolepersist off", description: 'Disable role persist on rejoin', permissions: 'Manage Roles' },
    { id: 'safemode', label: 'rolepersist safemode <on|off>', usage: "'rolepersist safemode <on|off>", description: 'Strip staff/admin permissions when restoring roles', permissions: 'Manage Roles' },
    { id: 'show', label: 'rolepersist show <@user|id>', usage: "'rolepersist show <@user|id>", description: 'Show a user\'s saved persisted roles', permissions: 'Manage Roles' },
    { id: 'clear', label: 'rolepersist clear <@user|id>', usage: "'rolepersist clear <@user|id>", description: 'Clear a user\'s saved persisted roles', permissions: 'Manage Roles' },
  ],
  automod: [
    { id: 'status', label: 'automod status', usage: "'automod status", description: 'Show current automod configuration', permissions: 'Manage Server' },
    { id: 'on', label: 'automod on', usage: "'automod on", description: 'Enable automod', permissions: 'Manage Server' },
    { id: 'duration', label: 'automod <duration>', usage: "'automod <duration>", description: 'Enable automod for a set duration (e.g. 5m)', permissions: 'Manage Server' },
    { id: 'off', label: 'automod off', usage: "'automod off", description: 'Disable automod', permissions: 'Manage Server' },
    { id: 'toggle', label: 'automod toggle', usage: "'automod toggle", description: 'Toggle automod on/off', permissions: 'Manage Server' },
    { id: 'timeouts', label: 'automod timeouts', usage: "'automod timeouts <on|off>", description: 'Enable/disable escalating timeouts', permissions: 'Manage Server' },
    { id: 'whitelist', label: 'automod whitelist', usage: "'automod whitelist <add|remove> <@user>", description: 'Manage automod whitelist', permissions: 'Manage Server' },
    { id: 'automodconfig', label: 'automodconfig', module: 'automodconfig' },
  ],
  vc: [
    { id: 'vc', label: 'vc', module: 'vc' },
    { id: 'vcsetup', label: 'vcsetup', module: 'vcsetup' },
    { id: 'voicemod', label: 'voicemod', module: 'voicemod' },
  ],
  mp4: [
    { id: 'mp4', label: 'mp4 <url1> [url2 ... url5]', usage: "'mp4 <url1> [url2 ... url5]", description: 'Download videos from up to 5 URLs (yt-dlp or Cobalt API)', permissions: 'Everyone' },
    { id: 'reels', label: 'reels <ig|tt> <username>', usage: "'reels <ig|tt> <username>", description: 'Browse and watch TikTok/Instagram reels', permissions: 'Everyone' },
    { id: 'fyp', label: "fyp [tt] [topic]", usage: "'fyp [tt] [topic]", description: 'Browse TikTok FYP or search videos by topic', permissions: 'Everyone' },
  ],
  ghostwatch: [
    { id: 'add', label: 'ghostwatch <@user>', usage: "'ghostwatch <@user>", description: 'Start watching a user for ghost pings', permissions: 'Everyone' },
    { id: 'list', label: 'ghostwatch list', usage: "'ghostwatch list", description: 'List your active ghost watches', permissions: 'Everyone' },
    { id: 'remove', label: 'ghostwatch remove <@user>', usage: "'ghostwatch remove <@user>", description: 'Stop watching a user for ghost pings', permissions: 'Everyone' },
    { id: 'ghostpings', label: 'ghostpings [count]', module: 'ghostpings' },
  ],
  ppanic: [
    { id: 'ppanic', label: 'ppanic', module: 'ppanic' },
    { id: 'ppanicconfig', label: 'ppanicconfig', module: 'ppanicconfig' },
  ],
  team: [
    { id: 'team', label: 'team', module: 'team' },
    { id: 'teambattle', label: 'teambattle', module: 'teambattle' },
    { id: 'teamduel', label: 'teamduel', module: 'teamduel' },
    { id: 'teamship', label: 'teamship', module: 'teamship' },
    { id: 'teamconfig', label: 'teamconfig', module: 'teamconfig' },
  ],
  steal: [
    { id: 'steal', label: 'steal', module: 'steal' },
    { id: 'emoji', label: 'emoji', module: 'emoji' },
    { id: 'sticker', label: 'sticker', module: 'sticker' },
  ],
  time: [
    { id: 'time', label: 'time', module: 'time' },
    { id: 'tz', label: 'tz', module: 'tz' },
  ],
  av: [
    { id: 'av', label: 'av', module: 'av' },
    { id: 'banner', label: 'banner', module: 'banner' },
    { id: 'serverav', label: 'serverav', module: 'serverav' },
    { id: 'serverbanner', label: 'serverbanner', module: 'serverbanner' },
  ],
  skullboard: [
    { id: 'skullboard', label: 'skullboard', module: 'skullboard' },
    { id: 'skulls', label: 'skulls', module: 'skulls' },
    { id: 'skullreset', label: 'skullreset', module: 'skullreset' },
    { id: 'skullsync', label: 'skullsync', module: 'skullsync' },
  ],
  brand: [
    { id: 'brand', label: 'brand', module: 'brand' },
    { id: 'unbrand', label: 'unbrand', module: 'unbrand' },
  ],
  lock: [
    { id: 'lock', label: 'lock', module: 'lock' },
    { id: 'unlock', label: 'unlock', module: 'unlock' },
    { id: 'lockall', label: 'lockall', module: 'lockall' },
    { id: 'unlockall', label: 'unlockall', module: 'unlockall' },
  ],
  hide: [
    { id: 'hide', label: 'hide', module: 'hide' },
    { id: 'unhide', label: 'unhide', module: 'unhide' },
  ],
  soulmate: [
    { id: 'soulmatch', label: 'soulmatch', module: 'soulmatch' },
    { id: 'soulmate', label: 'soulmate', module: 'soulmate' },
    { id: 'soulmateconfig', label: 'soulmateconfig', module: 'soulmateconfig' },
  ],
  alias: [
    { id: 'alias', label: 'alias', module: 'alias' },
    { id: 'disable', label: 'disable', module: 'disable' },
    { id: 'enable', label: 'enable', module: 'enable' },
  ],
  afk: [
    { id: 'afk', label: 'afk [reason]', usage: "'afk [reason]", description: 'Set your AFK status with an optional reason', permissions: 'Everyone' },
    { id: 'mood', label: 'afk mood <user>', usage: "'afk mood <@user|username|id> <mood|clear>", description: 'Set or clear a per-person reply mood', permissions: 'Everyone' },
    { id: 'moods', label: 'afk moods', usage: "'afk moods", description: 'List your saved per-person moods', permissions: 'Everyone' },
  ],
  moderation: [
    { id: 'kick', label: 'kick', module: 'kick' },
    { id: 'timeout', label: 'timeout', module: 'timeout' },
    { id: 'ban', label: 'ban', module: 'ban' },
    { id: 'unban', label: 'unban', module: 'unban' },
    { id: 'jail', label: 'jail', module: 'jail' },
    { id: 'unjail', label: 'unjail', module: 'unjail' },
    { id: 'hardjail', label: 'hardjail', module: 'hardjail' },
    { id: 'nick', label: 'nick', module: 'nick' },
    { id: 'nickme', label: 'nickme', module: 'nickme' },
    { id: 'role', label: 'role', module: 'role' },
    { id: 'purge', label: 'purge', module: 'purge' },
    { id: 'selfpurge', label: 'selfpurge', module: 'selfpurge' },
  ],
  modvoice: [
    { id: 'voicemod', label: 'voicemod', module: 'voicemod' },
    { id: 'vc', label: 'vc', module: 'vc' },
  ],
};

// Route direct lookups of non-module subcommands (e.g. `'help unban`) to their
// owning group's help card so hidden secondaries stay reachable outside the
// category listing.
const INLINE_MEMBER_ROUTE = new Map();
for (const [group, entries] of Object.entries(commandGroups)) {
  for (const entry of entries) {
    if (!entry.module) INLINE_MEMBER_ROUTE.set(entry.id, group);
  }
}

const CATEGORY_KEYWORDS = {
  Moderation: ['ban', 'unban', 'banlist', 'banconfig', 'kick', 'timeout', 'imute', 'tolist', 'jail', 'unjail', 'hardjail', 'jailconfig', 'purge', 'selfpurge', 'role', 'deadroles', 'clearsnipe', 'rolehistory', 'nick', 'nickme', 'lock', 'lockall', 'unlock', 'unlockall', 'hide', 'unhide', 'brand', 'unbrand', 'voicemod', 'dnr', 'undnr', 'dnrlist', 'dnrhistory', 'dossier', 'report', 'rollback', 'rolepersist', 'filter'],
  Security: ['antinuke', 'automod', 'automodconfig', 'raidshield', 'scamguard', 'guard', 'guardconfig', 'protect', 'unprotect', 'ghostwatch', 'ghostpings', 'jury', 'juryvotes', 'juryconfig', 'fakemod'],
  Config: ['enable', 'disable', 'disablecommand', 'enablecommand', 'alias', 'dmconfig', 'fakemod', 'forumlog', 'skullboard', 'skulls', 'skullreset', 'skullsync', 'vcsetup', 'quotelink', 'fix', 'jailconfig', 'banconfig', 'ppanicconfig', 'teamconfig', 'soulmateconfig', 'genderrole'],
  Utility: ['av', 'banner', 'serverav', 'serverbanner', 'member', 'roleinfo', 'inrole', 'servertag', 'time', 'tz', 'steal', 'emoji', 'sticker', 'ai', 'explain', 'help', 'link', 'cohort', 'apply', 'leaderboard', 'rank', 'ping', 'vc', 'show', 'message', 'textinserver', 'mp4', 'reels', 'fyp', 'snipe', 'editsnipe', 'reactionsnipe', 'clearsnipe', 'aidetect', 'afk', 'translate', 'checkuser'],
  Fun: ['nuke', 'ppanic', 'ppanicconfig', 'team', 'teamduel', 'teambattle', 'teamship', 'teamconfig', 'react', 'potato', 'image', 'imagefilter', 'gif', 'play', 'soulmate', 'soulmateconfig', 'soulmatch', 'news', 'pulse', 'quote', 'morph', 'eject', 'pet', 'wrapped', 'setrank'],
  Roleplay: ['kiss', 'slap', 'hug', 'kill', 'marry'],
  Roleplay: ['kiss', 'slap', 'hug', 'kill', 'marry'],
  Owner: ['leaveserver', 'serverlist', 'getinvite', 'vconsole', 'almight', 'syncactivity', 'preview'],
};

const CATEGORY_ORDER = ['Moderation', 'Security', 'Config', 'Utility', 'Fun', 'Roleplay'];
const CATEGORY_SYMBOLS = {
  Moderation: '⛨',
  Security: '⛓',
  Config: '⚙',
  Utility: '🛠',
  Fun: '◈',
  Roleplay: '✦',
  Owner: '⌁',
};

function filterVisible(names, owner) {
  return owner ? names : names.filter((n) => !OWNER_ONLY.has(n));
}

function getCategoryOrder(owner) {
  return owner ? [...CATEGORY_ORDER, 'Owner'] : CATEGORY_ORDER;
}

function loadCommandModules() {
  const modules = new Map();
  const commandsPath = __dirname;
  const files = fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'));

  for (const file of files) {
    try {
      const cmd = require(path.join(commandsPath, file));
      if (cmd && cmd.name) modules.set(cmd.name, cmd);
    } catch {
      const fallbackName = file.replace('.js', '');
      modules.set(fallbackName, {
        name: fallbackName,
        description: 'No description available.',
        aliases: [],
        usage: '',
        permissions: 'Everyone',
      });
    }
  }
  return modules;
}

function inferCategory(cmdName) {
  if (OWNER_ONLY.has(cmdName)) return 'Owner';
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.includes(cmdName)) return cat;
  }
  return 'Utility';
}

const HIDDEN_CATEGORY = new Set([
  'unban', 'banlist', 'banconfig',
  'unjail', 'hardjail', 'jailconfig',
  'undnr', 'dnrlist', 'dnrhistory',
  'unbrand',
  'unlock', 'lockall', 'unlockall',
  'unhide',
  'roleinfo', 'inrole', 'rolehistory',
  'juryvotes', 'juryconfig',
  'guardconfig',
  'unprotect',
  'ghostpings',
  'skulls', 'skullreset', 'skullsync',
  'vcsetup', 'voicemod',
  'editsnipe', 'reactionsnipe', 'clearsnipe',
  'teambattle', 'teamduel', 'teamship', 'teamconfig',
  'ppanicconfig',
  'soulmateconfig',
  'emoji', 'sticker',
  'tz',
  'banner', 'serverav', 'serverbanner',
  'nickme',
  'selfpurge',
  'purge_user', 'purge_links', 'purge_images',
  'automodconfig',
  'tt', 'ig',
]);

function buildCategoryMap(modules, owner = false) {
  const cats = getCategoryOrder(owner);
  const map = {};
  for (const cat of cats) map[cat] = [];
  for (const [name, cmd] of modules) {
    if (HIDDEN_CATEGORY.has(name)) continue;
    if (isGloballyDisabled(name)) continue;
    if (OWNER_ONLY.has(name) && !owner) continue;
    const cat = inferCategory(name);
    if (cat === 'Owner' && !owner) continue;
    if (!map[cat]) map[cat] = [];
    map[cat].push({ name, ...cmd });
  }
  for (const cat of cats) {
    map[cat].sort((a, b) => a.name.localeCompare(b.name));
  }
  return map;
}

function getFeatureGroup(cmdName) {
  for (const [group, commands] of Object.entries(FEATURE_GROUPS)) {
    if (commands.includes(cmdName)) return group;
  }
  return null;
}

function getRelatedCommands(cmdName) {
  const group = getFeatureGroup(cmdName);
  return group ? FEATURE_GROUPS[group] : [];
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

function formatPermission(perm) {
  if (Array.isArray(perm)) perm = perm.join(', ');
  if (!perm || perm === 'Everyone' || perm === 'everyone') return 'Everyone';
  const permMap = {
    Administrator: 'Administrator',
    ManageGuild: 'Manage Server',
    ManageRoles: 'Manage Roles',
    ManageChannels: 'Manage Channels',
    ManageMessages: 'Manage Messages',
    BanMembers: 'Ban Members',
    KickMembers: 'Kick Members',
    ModerateMembers: 'Moderate Members',
    ViewAuditLog: 'View Audit Log',
    MentionEveryone: 'Mention Everyone',
  };
  return permMap[perm] || perm;
}

function buildHomeEmbed(modules, client, owner = false) {
  const allCommands = owner
    ? modules
    : new Map([...modules].filter(([name]) => !OWNER_ONLY.has(name) && !isGloballyDisabled(name)));

  return brandEmbed(new EmbedBuilder(), client)
    .setThumbnail(client.user.displayAvatarURL({ size: 128 }))
    .setTitle('◈ Vritra')
    .setDescription('Built for speed, protection, and clean server control.\nEverything you need—nothing in the way.')
    .addFields(
      { name: 'Prefix', value: "`'`", inline: true },
      { name: 'Commands', value: `\`${allCommands.size}\``, inline: true },
      { name: 'Latency', value: `\`${Math.max(0, client.ws.ping)}ms\``, inline: true }
    )
    .setColor(EMBED_COLOR)
    .setFooter({ text: "Select a category below • 'help <command> for details" });
}

function buildCategorySelectMenu(owner = false) {
  const cats = getCategoryOrder(owner);
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('help_category')
      .setPlaceholder('Select a category')
      .addOptions(
        cats.map((cat) => ({
          label: cat,
          value: cat.toLowerCase(),
          description: `${CATEGORY_SYMBOLS[cat] || '◈'} Browse ${cat} commands`,
        }))
      )
  );
}

function buildCloseButton() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('help_close')
      .setLabel('✖')
      .setStyle(ButtonStyle.Danger)
  );
}

function buildCategoryEmbed(modules, category, page = 1, owner = false) {
  const categoryMap = buildCategoryMap(modules, owner);
  const commands = categoryMap[category] || [];
  const totalPages = Math.ceil(commands.length / COMMANDS_PER_PAGE) || 1;
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * COMMANDS_PER_PAGE;
  const pageCommands = commands.slice(start, start + COMMANDS_PER_PAGE);

  const symbol = CATEGORY_SYMBOLS[category] || '•';
  const lines = pageCommands.map(
    (cmd) => `\`${PREFIX}${cmd.name}\` — ${(cmd.description || 'No description').slice(0, 55)}`
  );

  const description = lines.length ? lines.join('\n') : 'No commands in this category.';

  return brandEmbed(new EmbedBuilder(), client)
    .setTitle(`${symbol} ${category}`)
    .setDescription(description)
    .setColor(EMBED_COLOR)
    .setFooter({
      text: `Page ${safePage}/${totalPages} • Type ${PREFIX}help <command> for details`,
    });
}

function buildCommandSelectMenu(modules, category, page = 1, owner = false) {
  const categoryMap = buildCategoryMap(modules, owner);
  const commands = categoryMap[category] || [];
  const totalPages = Math.ceil(commands.length / COMMANDS_PER_PAGE) || 1;
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * COMMANDS_PER_PAGE;
  const pageCommands = commands.slice(start, start + COMMANDS_PER_PAGE);

  const options = pageCommands.map((cmd) => ({
    label: cmd.name,
    value: cmd.name,
    description: (cmd.description || 'No description').slice(0, 100),
  }));

  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('help_command')
      .setPlaceholder('Inspect a command...')
      .addOptions(options.length ? options : [{ label: 'No commands', value: 'none', description: 'This category is empty' }])
  );
}

function buildPaginationRow(page, totalPages) {
  const row = new ActionRowBuilder();

  if (page > 1) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('help_prev')
        .setLabel('◀')
        .setStyle(ButtonStyle.Secondary)
    );
  }

  if (page < totalPages) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId('help_next')
        .setLabel('▶')
        .setStyle(ButtonStyle.Secondary)
    );
  }

  row.addComponents(
    new ButtonBuilder()
      .setCustomId('help_home')
      .setLabel('← Home')
      .setStyle(ButtonStyle.Secondary)
  );

  row.addComponents(
    new ButtonBuilder()
      .setCustomId('help_close')
      .setLabel('✖')
      .setStyle(ButtonStyle.Danger)
  );

  return row;
}

function extractParameters(usage) {
  if (!usage) return 'None';
  const matches = usage.match(/[<\[][^>\]]+[>\]]/g) || [];
  const names = matches.map((m) => m.replace(/[<>[\]]/g, '').trim()).filter(Boolean);
  return names.length ? names.join(', ') : 'None';
}

function generateExample(usage) {
  if (!usage) return '';
  let ex = usage;
  ex = ex.replace(/<@user>/g, '@user');
  ex = ex.replace(/<#channel>/g, '#general');
  ex = ex.replace(/<@role>/g, '@role');
  ex = ex.replace(/<duration>/g, '1h');
  ex = ex.replace(/\[reason\]/g, 'Breaking rules');
  ex = ex.replace(/<[^>]+>/g, (m) => m.slice(1, -1));
  ex = ex.replace(/\[[^\]]+\]/g, (m) => m.slice(1, -1));
  return ex;
}

function normalizeUsage(cmd) {
  let u = cmd.usage || USAGE_FALLBACKS[cmd.name];
  if (!u) return `${PREFIX}${cmd.name}`;
  if (u.startsWith(`${PREFIX}${cmd.name}`)) return u;
  if (u.startsWith(cmd.name)) return `${PREFIX}${u}`;
  return `${PREFIX}${cmd.name} ${u}`;
}

// Remove duplicate leading command name from usage for syntax display
function syntaxUsage(usage, name) {
  let u = usage;
  if (u.startsWith(`${PREFIX}${name} `)) u = u.slice(`${PREFIX}${name} `.length);
  else if (u.startsWith(`${PREFIX}${name}`)) u = u.slice(`${PREFIX}${name}`.length).trim();
  if (u.startsWith(name + ' ')) u = u.slice(name.length + 1);
  return u ? `\`${PREFIX}${u}\`` : `\`${PREFIX}${name}\``;
}

function buildCardEmbed({ name, description, permissions, aliases, category, group, usage, example, parameters, isGroup, index = 0, client, groupLabel }) {
  const aliasText = aliases?.length
    ? aliases.map((a) => `\`${PREFIX}${a}\``).join(', ')
    : 'None';
  let resolvedUsage = usage || USAGE_FALLBACKS[name] || `${PREFIX}${name}`;
  if (resolvedUsage === `${PREFIX}${name}` && USAGE_FALLBACKS[name]) resolvedUsage = USAGE_FALLBACKS[name];
  if (!resolvedUsage.startsWith(PREFIX)) resolvedUsage = `${PREFIX}${resolvedUsage}`;
  const ex = example || generateExample(resolvedUsage);
  const syntax = `\`${resolvedUsage}\``;

  const groupLength = group?.length || 1;
  const page = Math.max(1, Math.min((index ?? 0) + 1, groupLength));
  const footer = `Page ${page}/${groupLength} • Module: ${(category || 'utility').toLowerCase()}`;

  return brandEmbed(new EmbedBuilder(), client)
    .setTitle(`◈ '${name}`)
    .setDescription(
      [
        description || 'No description available.',
        '',
        `Syntax: ${syntax}`,
        `Example: \`${ex}\``,
      ].join('\n')
    )
    .addFields(
      { name: 'Aliases', value: aliasText, inline: true },
      { name: 'Permission', value: formatPermission(permissions), inline: true },
      { name: 'Group', value: groupLabel || category || 'Utility', inline: true }
    )
    .setColor(EMBED_COLOR)
    .setFooter({ text: footer });
}

function buildModuleCard(modules, name, client) {
  const cmd = modules.get(name);
  if (!cmd) return null;
  const group = getFeatureGroup(cmd.name);
  const related = group ? FEATURE_GROUPS[group].filter((c) => c !== cmd.name) : [];
  const isGroup = related.length > 0;
  const groupCmds = isGroup ? FEATURE_GROUPS[group] : [cmd.name];
  const index = groupCmds.indexOf(cmd.name);
  return buildCardEmbed({
    name: cmd.name,
    description: cmd.description,
    permissions: cmd.permissions,
    aliases: cmd.aliases,
    category: inferCategory(cmd.name),
    group: groupCmds,
    groupLabel: group ? capitalize(group) : undefined,
    usage: normalizeUsage(cmd),
    example: cmd.example,
    parameters: cmd.parameters,
    isGroup,
    index,
    client,
  });
}

function buildEntryCard(entry, group, index = 0, client) {
  const groupArr = commandGroups[group] || [];
  const groupCmds = groupArr.map((e) => e.id);
  return buildCardEmbed({
    name: entry.id,
    description: entry.description,
    permissions: entry.permissions,
    aliases: entry.aliases,
    category: group,
    groupLabel: capitalize(group),
    group: groupCmds,
    groupLabel: capitalize(group),
    usage: entry.usage,
    example: entry.example,
    parameters: entry.parameters,
    isGroup: true,
    index,
    client,
  });
}

function buildGroupOptions(group, activeId) {
  return commandGroups[group].map((entry) => ({
    label: entry.label,
    value: `${group}::${entry.id}`,
    description: (entry.description || 'No description available.').slice(0, 100),
    default: entry.id === activeId,
  }));
}

function buildCommandCard(modules, cardKey, client, owner = false) {
  if (OWNER_ONLY.has(cardKey) && !owner) return null;
  if (isGloballyDisabled(cardKey)) return null;
  let embed = null;
  let dropdown = null;
  let activeName = cardKey;

  if (cardKey.includes('::')) {
    const [group, id] = cardKey.split('::');
    const entry = commandGroups[group]?.find((e) => e.id === id);
    if (!entry) return null;
     embed = entry.module
      ? buildModuleCard(modules, entry.module, client)
      : buildEntryCard(entry, group, commandGroups[group].findIndex((e) => e.id === id), client);
    activeName = id;
    dropdown = buildGroupOptions(group, id);
  } else if (commandGroups[cardKey]) {
    const group = cardKey;
    const first = commandGroups[group][0];
     embed = first.module
      ? buildModuleCard(modules, first.module, client)
      : buildEntryCard(first, group, 0, client);
    activeName = first.id;
    dropdown = buildGroupOptions(group, first.id);
  } else {
    embed = buildModuleCard(modules, cardKey, client);
    if (!embed) return null;
    const group = getFeatureGroup(cardKey);
    if (group && commandGroups[group]) {
      // Reuse the owning group's subcommand dropdown so module subcommands
      // (e.g. `'help banlist`) stay consistent with `'help ban`.
      const active = commandGroups[group].find((e) => e.id === cardKey || e.module === cardKey);
      dropdown = buildGroupOptions(group, active ? active.id : cardKey);
    } else {
      const groupCmds = group ? filterVisible(FEATURE_GROUPS[group], owner) : [];
      if (groupCmds.length) {
        dropdown = groupCmds.map((c) => {
          const rc = modules.get(c);
          return {
            label: c,
            value: c,
            description: (rc?.description || 'No description available.').slice(0, 100),
            default: c === cardKey,
          };
        });
      } else {
        // Always render the dropdown when inspecting a command, even for
        // standalone commands with a single entry.
        const rc = modules.get(cardKey);
        dropdown = [{
          label: cardKey,
          value: cardKey,
          description: (rc?.description || 'No description available.').slice(0, 100),
          default: true,
        }];
      }
    }
  }

  if (!embed) return null;

  const rows = [];

  if (dropdown?.length) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('help_related')
          .setPlaceholder(`'${activeName}`)
          .addOptions(dropdown)
      )
    );
  }

  rows.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('help_home')
        .setLabel('← Home')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('help_close')
        .setLabel('✖')
        .setStyle(ButtonStyle.Danger)
    )
  );

  return { embed, rows };
}

function resolveQuery(args, modules) {
  const lookup = (raw) => {
    if (!raw) return null;
    const direct = modules.get(raw);
    if (direct) return direct.name;
    const byAlias = [...modules.values()].find((c) => c.aliases?.includes(raw));
    return byAlias ? byAlias.name : raw;
  };

  const first = (args[0] || '').toLowerCase().replace(/^['"]/, '');
  if (['help', 'h', 'commands'].includes(first)) {
    return lookup((args[1] || '').toLowerCase().replace(/^['"]/, ''));
  }
  return lookup(first);
}

module.exports = {
  name: 'help',
  aliases: ['h', 'commands'],
  description: 'Interactive help menu and command help cards',
  usage: 'help [command]',
  async execute(message, args, client) {
    const modules = loadCommandModules();
    let query = resolveQuery(args, modules);
const owner = isOwner(message.author.id);

    if (!owner && query) {
      const q = query.includes('::') ? query.split('::')[1] : query;
      if (OWNER_ONLY.has(q) || q === 'owner') return;
    }
    if (query && INLINE_MEMBER_ROUTE.has(query)) {
      query = `${INLINE_MEMBER_ROUTE.get(query)}::${query}`;
    }

    let state = { screen: 'home', category: null, page: 1, command: null };
    let payload;

    if (query && !(OWNER_ONLY.has(query) && !owner) && (modules.has(query) || commandGroups[query] || query.includes('::'))) {
      state.screen = 'command';
      state.command = query;
      const card = buildCommandCard(modules, query, client, owner);
      payload = card ? { embeds: [card.embed], components: card.rows } : { embeds: [buildHomeEmbed(modules, client, owner)], components: [buildCategorySelectMenu(owner), buildCloseButton()] };
    } else if (query && getCategoryOrder(owner).map((c) => c.toLowerCase()).includes(query.toLowerCase())) {
      state.screen = 'category';
      state.category = getCategoryOrder(owner).find((c) => c.toLowerCase() === query.toLowerCase());
      state.page = 1;
      const embed = buildCategoryEmbed(modules, state.category, 1, owner);
      const totalPages = Math.ceil((buildCategoryMap(modules, owner)[state.category]?.length || 0) / COMMANDS_PER_PAGE) || 1;
      payload = { embeds: [embed], components: [buildCategorySelectMenu(owner), buildCommandSelectMenu(modules, state.category, 1, owner), buildPaginationRow(1, totalPages)] };
    } else if (query) {
      return sendError(message, 'Unknown Command', `No command or subcommand named \`${query}\`.`);
    } else {
      payload = { embeds: [buildHomeEmbed(modules, client, owner)], components: [buildCategorySelectMenu(owner), buildCloseButton()] };
    }

    payload.allowedMentions = { repliedUser: false };

    const helpMsg = await message.reply(payload).catch(() => null);
    if (!helpMsg) return;

    const collector = helpMsg.createMessageComponentCollector({
      time: TIMEOUT_MS,
    });

    // Build the payload for the current state so any interaction can be
    // acknowledged immediately with `interaction.editReply(...)`.
    const buildPayload = () => {
      let newPayload;
      if (state.screen === 'home') {
        newPayload = { embeds: [buildHomeEmbed(modules, client, owner)], components: [buildCategorySelectMenu(owner), buildCloseButton()] };
      } else if (state.screen === 'category') {
        const embed = buildCategoryEmbed(modules, state.category, state.page, owner);
        const totalPages = Math.ceil((buildCategoryMap(modules, owner)[state.category]?.length || 0) / COMMANDS_PER_PAGE) || 1;
        newPayload = { embeds: [embed], components: [buildCategorySelectMenu(owner), buildCommandSelectMenu(modules, state.category, state.page, owner), buildPaginationRow(state.page, totalPages)] };
      } else if (state.screen === 'command') {
        const card = buildCommandCard(modules, state.command, client, owner);
        newPayload = card ? { embeds: [card.embed], components: card.rows } : { embeds: [buildHomeEmbed(modules, client, owner)], components: [buildCategorySelectMenu(owner), buildCloseButton()] };
      }
      newPayload.allowedMentions = { repliedUser: false };
      return newPayload;
    };

    collector.on('collect', async (i) => {
      console.log('[HELP INTERACTION]', i.customId, i.componentType);
      try {
        if (i.user.id !== message.author.id) {
          await i.reply({ content: 'Only the command author can use these buttons.', ephemeral: true }).catch(() => {});
          return;
        }

        await i.deferUpdate().catch((err) => console.error('[HELP DEFER ERROR]', i.customId, err));

        if (i.isStringSelectMenu()) {
          if (i.customId === 'help_category') {
            state.screen = 'category';
            state.category = getCategoryOrder(owner).find((c) => c.toLowerCase() === i.values[0]);
            state.page = 1;
            state.command = null;
            await i.editReply(buildPayload());
            return;
          }

          if (i.customId === 'help_command') {
            const selected = i.values[0];
            if (selected !== 'none') {
              state.screen = 'command';
              state.command = selected;
            }
            await i.editReply(buildPayload());
            return;
          }

          if (i.customId === 'help_related') {
            state.screen = 'command';
            state.command = i.values[0];
            await i.editReply(buildPayload());
            return;
          }
        }

        if (i.isButton()) {
          if (i.customId === 'help_close') {
            await i.message.delete().catch(() => {});
            collector.stop('closed');
            return;
          }

          if (i.customId === 'help_home') {
            state.screen = 'home';
            state.category = null;
            state.page = 1;
            state.command = null;
            await i.editReply(buildPayload());
            return;
          }

          if (i.customId === 'help_prev') {
            if (state.screen === 'category' && state.page > 1) {
              state.page--;
            }
            await i.editReply(buildPayload());
            return;
          }

          if (i.customId === 'help_next') {
            if (state.screen === 'category') {
              const totalPages = Math.ceil((buildCategoryMap(modules, owner)[state.category]?.length || 0) / COMMANDS_PER_PAGE) || 1;
              if (state.page < totalPages) {
                state.page++;
              }
            }
            await i.editReply(buildPayload());
            return;
          }
        }
      } catch (err) {
        console.error('[HELP INTERACTION ERROR]', i.customId, err);
      }
    });

    collector.on('end', (_, reason) => {
      if (reason !== 'closed') {
        const disabledComponents = helpMsg.components.map((row) =>
          new ActionRowBuilder().addComponents(row.components.map((c) => (c.setDisabled ? c.setDisabled(true) : c)))
        );
        helpMsg.edit({ components: disabledComponents }).catch(() => {});
      }
    });
  },
  preview: async (message, client) => {
    const modules = loadCommandModules();
    const owner = isOwner(message.author.id);
    return { embeds: [buildHomeEmbed(modules, client, owner)], components: [] };
  },
};