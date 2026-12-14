const { readJSON, writeJSON } = require('./storage.js');

const JURY_FILE = './data/jury.json';
const VOTES_FILE = './data/jury_votes.json';
const DEFAULT_DURATION = 5 * 60 * 1000;
const DEFAULT_THRESHOLD = 0.5;
const DEFAULT_TIMEOUT_MS = 60 * 60 * 1000;
const DEFAULT_MIN_VOTES = 10;

function parseDuration(str) {
  if (!str) return null;
  const match = String(str).trim().match(/^(\d+)([smhd])$/i);
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  if (!value || !multipliers[unit]) return null;
  return value * multipliers[unit];
}

function formatDuration(ms) {
  if (!ms || ms < 1000) return '0s';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds && !days && !hours) parts.push(`${seconds}s`);
  return parts.join(' ') || `${totalSeconds}s`;
}

function getJuryConfig(guildId) {
  const config = readJSON(JURY_FILE, {});
  const guildConfig = config[guildId] || {};
  return {
    enabled: guildConfig.enabled ?? true,
    threshold: guildConfig.threshold ?? DEFAULT_THRESHOLD,
    timeoutMs: guildConfig.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    minVotes: guildConfig.minVotes ?? DEFAULT_MIN_VOTES,
    voterRoleId: guildConfig.voterRoleId ?? null,
  };
}

function setJuryConfig(guildId, config) {
  const allConfig = readJSON(JURY_FILE, {});
  allConfig[guildId] = config;
  writeJSON(JURY_FILE, allConfig);
}

function getActiveTrial(guildId) {
  const votes = readJSON(VOTES_FILE, {});
  const guildVotes = votes[guildId] || {};
  
  for (const [trialId, trial] of Object.entries(guildVotes)) {
    if (trial.status === 'active' && trial.expiresAt > Date.now()) {
      return { trialId, ...trial };
    }
  }
  return null;
}

function getTrial(guildId, trialId) {
  const votes = readJSON(VOTES_FILE, {});
  return votes[guildId]?.[trialId] || null;
}

function createTrial(guildId, targetId, reason, initiatorId, duration = DEFAULT_DURATION, channelId = null) {
  const trialId = `trial_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const expiresAt = Date.now() + duration;
  
  const trial = {
    trialId,
    targetId,
    reason,
    initiatorId,
    channelId,
    messageId: null,
    status: 'active',
    createdAt: Date.now(),
    expiresAt,
    votes: { guilty: [], innocent: [] }
  };
  
  const votes = readJSON(VOTES_FILE, {});
  if (!votes[guildId]) votes[guildId] = {};
  votes[guildId][trialId] = trial;
  writeJSON(VOTES_FILE, votes);
  
  return trial;
}

function setTrialMessage(guildId, trialId, channelId, messageId) {
  const votes = readJSON(VOTES_FILE, {});
  if (!votes[guildId] || !votes[guildId][trialId]) return null;
  if (channelId) votes[guildId][trialId].channelId = channelId;
  votes[guildId][trialId].messageId = messageId;
  writeJSON(VOTES_FILE, votes);
  return votes[guildId][trialId];
}

function endTrial(guildId, trialId, result) {
  const votes = readJSON(VOTES_FILE, {});
  if (!votes[guildId] || !votes[guildId][trialId]) return null;
  
  votes[guildId][trialId].status = result;
  votes[guildId][trialId].endedAt = Date.now();
  writeJSON(VOTES_FILE, votes);
  
  return votes[guildId][trialId];
}

function addVote(guildId, trialId, userId, vote) {
  const votes = readJSON(VOTES_FILE, {});
  if (!votes[guildId] || !votes[guildId][trialId]) return false;
  
  const trial = votes[guildId][trialId];
  if (trial.status !== 'active') return false;
  if (trial.expiresAt < Date.now()) return false;
  
  const hasVoted = trial.votes.guilty.includes(userId) || trial.votes.innocent.includes(userId);
  if (hasVoted) return false;
  
  if (vote === 'guilty') {
    trial.votes.guilty.push(userId);
  } else if (vote === 'innocent') {
    trial.votes.innocent.push(userId);
  } else {
    return false;
  }
  
  writeJSON(VOTES_FILE, votes);
  return true;
}

function getVoteCounts(trial) {
  return {
    guilty: trial.votes.guilty.length,
    innocent: trial.votes.innocent.length,
    total: trial.votes.guilty.length + trial.votes.innocent.length
  };
}

function checkTrialResult(trial, threshold, minVotes = 0) {
  const { guilty, total } = getVoteCounts(trial);

  if (total < minVotes) return 'inconclusive';
  if (total === 0) return 'innocent';

  const guiltyRatio = guilty / total;
  return guiltyRatio >= threshold ? 'guilty' : 'innocent';
}

function getTrialHistory(guildId, limit = 10) {
  const votes = readJSON(VOTES_FILE, {});
  const guildVotes = votes[guildId] || {};
  
  return Object.values(guildVotes)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

async function concludeTrial(client, guildId, trial) {
  if (trial.status !== 'active') return;
  
  const config = getJuryConfig(guildId);
  const result = checkTrialResult(trial, config.threshold, config.minVotes);
  endTrial(guildId, trial.trialId, result);
  
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  
  const channel = trial.channelId ? guild.channels.cache.get(trial.channelId) : null;
  const originalMessage = (channel && trial.messageId) ? await channel.messages.fetch(trial.messageId).catch(() => null) : null;
  
  if (originalMessage) {
    await originalMessage.edit({ components: [] }).catch(() => {});
  }
  
  const targetMember = await guild.members.fetch(trial.targetId).catch(() => null);
  
  const { COLORS, brandEmbed } = require('../utils/ui.js');
  const { EmbedBuilder } = require('discord.js');
  
  const counts = getVoteCounts(trial);
  const verdictColor = result === 'guilty'
    ? COLORS.deepRed
    : (result === 'inconclusive' ? COLORS.darkGray : COLORS.gold);
  
  const resultEmbed = brandEmbed(new EmbedBuilder(), client)
    .setDescription(`> **∞ Trial Concluded: ${result.toUpperCase()}**`)
    .setColor(verdictColor)
    .addFields(
      { name: 'Defendant', value: targetMember ? `${targetMember.user.tag} (${targetMember.id})` : `<@${trial.targetId}> (${trial.targetId})`, inline: true },
      { name: 'Verdict', value: result.toUpperCase(), inline: true },
      { name: 'Trial ID', value: `\`${trial.trialId}\``, inline: true },
      { name: 'Guilty Votes', value: counts.guilty.toString(), inline: true },
      { name: 'Innocent Votes', value: counts.innocent.toString(), inline: true },
      { name: 'Total Votes', value: `${counts.total} / ${config.minVotes} min`, inline: true }
    );
  
  if (channel) {
    await channel.send({ embeds: [brandEmbed(resultEmbed, client)] }).catch(() => {});
  }
  
  if (result === 'guilty' && targetMember && targetMember.moderatable) {
    try {
      await targetMember.timeout(config.timeoutMs, `Jury verdict: Guilty - ${trial.reason}`);
      if (channel) {
        await channel.send(`${targetMember} has been timed out for ${formatDuration(config.timeoutMs)}.`).catch(() => {});
      }
      const modLogService = require('../services/modLogService.js');
      await modLogService.logModAction(guild, {
        action: 'Jury Guilty Verdict',
        target: targetMember.user,
        moderator: client.user,
        reason: trial.reason,
        color: COLORS.deepRed
      });
    } catch (error) {
      console.error('Failed to timeout user:', error);
      if (channel) {
        await channel.send('Failed to apply timeout (missing permissions or role hierarchy).').catch(() => {});
      }
    }
  }
}

module.exports = {
  getJuryConfig,
  setJuryConfig,
  getActiveTrial,
  getTrial,
  setTrialMessage,
  createTrial,
  endTrial,
  addVote,
  getVoteCounts,
  checkTrialResult,
  getTrialHistory,
  DEFAULT_DURATION,
  DEFAULT_THRESHOLD,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MIN_VOTES,
  parseDuration,
  formatDuration,
  concludeTrial
};