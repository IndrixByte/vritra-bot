const { readJSON, writeJSON } = require('../utils/storage.js');
const { concludeTrial } = require('../utils/jury.js');
const automodService = require('./automodService.js');

const JAILS_PATH = './data/jails.json';
const TEMP_ROLES_PATH = './data/temp_roles.json';
const JURY_VOTES_PATH = './data/jury_votes.json';
const INTERVAL_MS = 30000;

async function runScheduledJuryChecks(client) {
  const votes = readJSON(JURY_VOTES_PATH, {});
  const now = Date.now();

  for (const [guildId, trials] of Object.entries(votes)) {
    if (!trials || typeof trials !== 'object') continue;
    for (const trial of Object.values(trials)) {
      if (trial && trial.status === 'active' && trial.expiresAt <= now) {
        try {
          await concludeTrial(client, guildId, trial);
        } catch (err) {
          console.error('Scheduler jury conclude error:', err);
        }
      }
    }
  }
}

async function runScheduledCleanup(client) {
  const now = Date.now();

  // 1. Clean expired fakemod temp roles
  const tempRoles = readJSON(TEMP_ROLES_PATH, {});
  let rolesChanged = false;

  for (const guildId of Object.keys(tempRoles)) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild || !Array.isArray(tempRoles[guildId])) continue;

    const remaining = [];
    for (const entry of tempRoles[guildId]) {
      if (entry.expiresAt && now >= entry.expiresAt) {
        rolesChanged = true;
        try {
          const member = await guild.members.fetch(entry.userId).catch(() => null);
          const role = guild.roles.cache.get(entry.roleId);
          if (member && role && member.roles.cache.has(role.id)) {
            await member.roles.remove(role, 'Temp role expired').catch(() => {});
          }
        } catch (err) {
          console.error('Scheduler temp role cleanup error:', err);
        }
      } else {
        remaining.push(entry);
      }
    }
    tempRoles[guildId] = remaining;
  }

  if (rolesChanged) {
    writeJSON(TEMP_ROLES_PATH, tempRoles);
  }

  // 2. Clean expired timed jails (if expiresAt is set on a jail entry)
  const jails = readJSON(JAILS_PATH, {});
  let jailsChanged = false;

  for (const guildId of Object.keys(jails)) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;

    for (const userId of Object.keys(jails[guildId])) {
      const entry = jails[guildId][userId];
      if (entry?.expiresAt && now >= entry.expiresAt) {
        jailsChanged = true;
        try {
          const member = await guild.members.fetch(userId).catch(() => null);
          if (member && member.manageable) {
            const botHighest = guild.members.me?.roles.highest.position ?? 0;
            const managed = member.roles.cache.filter(r => r.managed).map(r => r.id);
            const restored = (entry.roles || []).filter(id => {
              const r = guild.roles.cache.get(id);
              return r && !r.managed && r.id !== guild.id && r.position < botHighest;
            });
            await member.roles.set([...new Set([...managed, ...restored])], 'Timed jail expired').catch(() => {});
          }
        } catch (err) {
          console.error('Scheduler timed jail cleanup error:', err);
        }
        delete jails[guildId][userId];
      }
    }
    if (Object.keys(jails[guildId]).length === 0) {
      delete jails[guildId];
    }
  }

  if (jailsChanged) {
    writeJSON(JAILS_PATH, jails);
  }

  // 3. Auto-disable timed automod entries that have expired
  try {
    automodService.expireTimedAutomods();
  } catch (err) {
    console.error('Scheduler automod expiry error:', err);
  }
}

function startScheduler(client) {
  const tick = () => {
    runScheduledCleanup(client).catch(err => console.error('Scheduler tick error:', err));
    runScheduledJuryChecks(client).catch(err => console.error('Scheduler jury tick error:', err));
  };

  tick();
  setInterval(tick, INTERVAL_MS).unref();
}

module.exports = { startScheduler, runScheduledCleanup, runScheduledJuryChecks };