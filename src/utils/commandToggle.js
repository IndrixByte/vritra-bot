const { readJSON, writeJSON } = require('./storage.js');

const DISABLED_PATH = './data/disabled.json';

function load() {
  const data = readJSON(DISABLED_PATH, {});
  if (!data.global) data.global = [];
  if (!data.guilds) data.guilds = {};
  // migrate old array entries
  for (const key of Object.keys(data)) {
    if (key === 'global' || key === 'guilds') continue;
    const val = data[key];
    if (Array.isArray(val)) {
      if (!data.guilds[key]) data.guilds[key] = { server: [], channels: {} };
      if (!data.guilds[key].server) data.guilds[key].server = [];
      for (const c of val) {
        if (!data.guilds[key].server.includes(c)) data.guilds[key].server.push(c);
      }
      delete data[key];
    }
  }
  if (!data.global) data.global = [];
  if (!data.guilds) data.guilds = {};
  return data;
}

function save(data) {
  writeJSON(DISABLED_PATH, data);
}

function canonical(client, name) {
  if (!client || !client.prefixCommands) return (name || '').toLowerCase();
  const lower = (name || '').toLowerCase();
  const cmd = client.prefixCommands.get(lower);
  if (cmd && cmd.name) return cmd.name;
  // alias lookup
  for (const c of client.prefixCommands.values()) {
    if (c && Array.isArray(c.aliases) && c.aliases.map(a => a.toLowerCase()).includes(lower)) return c.name;
  }
  return lower;
}

function isGloballyDisabled(cmdName) {
  const data = load();
  return (data.global || []).includes(cmdName);
}

function isGuildDisabled(guildId, channelId, cmdName) {
  const data = load();
  const g = (data.guilds || {})[guildId];
  if (!g) return false;
  if ((g.server || []).includes(cmdName)) return true;
  const ch = (g.channels || {})[channelId] || [];
  return ch.includes(cmdName);
}

function disableGlobal(cmdName) {
  const data = load();
  if (!(data.global || []).includes(cmdName)) data.global.push(cmdName);
  save(data);
}

function enableGlobal(cmdName) {
  const data = load();
  data.global = (data.global || []).filter(n => n !== cmdName);
  save(data);
}

function disableInGuild(guildId, channelId, cmdName) {
  const data = load();
  if (!data.guilds) data.guilds = {};
  if (!data.guilds[guildId]) data.guilds[guildId] = { server: [], channels: {} };
  const g = data.guilds[guildId];
  if (!g.server) g.server = [];
  if (!g.channels) g.channels = {};
  if (channelId) {
    if (!g.channels[channelId]) g.channels[channelId] = [];
    if (!g.channels[channelId].includes(cmdName)) g.channels[channelId].push(cmdName);
  } else {
    if (!g.server.includes(cmdName)) g.server.push(cmdName);
  }
  save(data);
}

function enableInGuild(guildId, channelId, cmdName) {
  const data = load();
  const g = (data.guilds || {})[guildId];
  if (!g) return;
  if (channelId) {
    if (g.channels && g.channels[channelId]) {
      g.channels[channelId] = g.channels[channelId].filter(n => n !== cmdName);
    }
  } else {
    g.server = (g.server || []).filter(n => n !== cmdName);
  }
  save(data);
}

function getDisabledList(guildId) {
  const data = load();
  return {
    global: data.global || [],
    server: data.guilds?.[guildId]?.server || [],
    channels: data.guilds?.[guildId]?.channels || {},
  };
}

module.exports = {
  isGloballyDisabled,
  isGuildDisabled,
  disableGlobal,
  enableGlobal,
  disableInGuild,
  enableInGuild,
  getDisabledList,
  canonical,
  load,
};
