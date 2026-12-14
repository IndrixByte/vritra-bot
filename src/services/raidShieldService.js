const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { COLORS } = require('../utils/ui.js');

const RAID_CONFIG_PATH = './data/raid_shield.json';
const joinBuckets = new Map();
const activeLockdowns = new Map();

function getGuildConfig(guildId) {
  const data = readJSON(RAID_CONFIG_PATH, {});
  const cfg = data[guildId] || {};
  return {
    enabled: !!cfg.enabled,
    threshold: cfg.threshold ?? 6,
    windowMs: cfg.windowMs ?? 15000,
    minAccountAgeDays: cfg.minAccountAgeDays ?? 3,
    action: cfg.action || 'kick', // 'kick' | 'alert' | 'timeout'
    lockdownDurationMs: cfg.lockdownDurationMs ?? 5 * 60 * 1000
  };
}

function setGuildConfig(guildId, updates) {
  const data = readJSON(RAID_CONFIG_PATH, {});
  const current = getGuildConfig(guildId);
  data[guildId] = { ...current, ...updates };
  writeJSON(RAID_CONFIG_PATH, data);
  return data[guildId];
}

function isLockdownActive(guildId) {
  const until = activeLockdowns.get(guildId);
  if (!until) return false;
  if (Date.now() > until) {
    activeLockdowns.delete(guildId);
    return false;
  }
  return true;
}

function endLockdown(guildId) {
  activeLockdowns.delete(guildId);
}

async function handleMemberJoin(member) {
  const guild = member.guild;
  if (!guild || member.user.bot) return;

  const cfg = getGuildConfig(guild.id);
  if (!cfg.enabled) return;

  const now = Date.now();
  const bucket = (joinBuckets.get(guild.id) || []).filter(ts => now - ts <= cfg.windowMs);
  bucket.push(now);
  joinBuckets.set(guild.id, bucket);

  const triggeredSpike = bucket.length >= cfg.threshold;
  if (triggeredSpike && !isLockdownActive(guild.id)) {
    activeLockdowns.set(guild.id, now + cfg.lockdownDurationMs);
    joinBuckets.set(guild.id, []);

    const logChannel = guild.channels.cache.find(
      c => c.isTextBased() && ['mod-log', 'mod-logs', 'audit-log', 'audit-logs'].includes(c.name)
    );
    if (logChannel) {
      const embed = new EmbedBuilder()
        .setTitle('⚠︎ Raid Shield Triggered')
        .setColor(COLORS.deepRed)
        .setDescription(
          `Detected **${cfg.threshold}+ joins** within **${cfg.windowMs / 1000}s**.\n` +
          `Lockdown active for **${Math.round(cfg.lockdownDurationMs / 60000)} min** (action: \`${cfg.action}\` on accounts < ${cfg.minAccountAgeDays}d old).`
        )
        .setFooter({ text: 'Use \'rs unlock to end early' })
        .setTimestamp();
      await logChannel.send({ embeds: [embed] }).catch(() => {});
    }
  }

  if (!isLockdownActive(guild.id)) return;

  const accountAgeDays = (now - member.user.createdTimestamp) / (24 * 60 * 60 * 1000);
  if (accountAgeDays < cfg.minAccountAgeDays) {
    if (cfg.action === 'kick' && member.kickable) {
      await member.kick(`Raid Shield: account < ${cfg.minAccountAgeDays}d old during join spike`).catch(() => {});
    } else if (cfg.action === 'timeout' && member.moderatable) {
      await member.timeout(10 * 60 * 1000, 'Raid Shield: new account during join spike').catch(() => {});
    }
  }
}

module.exports = {
  getGuildConfig,
  setGuildConfig,
  isLockdownActive,
  endLockdown,
  handleMemberJoin
};
