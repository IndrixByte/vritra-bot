const axios = require('axios');
const { readJSON, writeJSON } = require('../utils/storage.js');

const AFK_PATH = './data/afk.json';

let afkCache = null;
const replyQueue = new Map();

const PREFETCH_FAILURE_COOLDOWN_MS = 60000;
const PREFETCH_STAGGER_MS = 1000;
const lastPrefetchFailureAt = new Map();

function isGeminiOverloaded(error) {
  if (error.response?.status === 429) return true;
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return true;
  const detail = (error.response?.data?.error?.message || error.message || String(error)).toLowerCase();
  return /high demand|overloaded|unavailable|timeout|502|503/.test(detail);
}

function recordPrefetchFailure(key) {
  lastPrefetchFailureAt.set(key, Date.now());
}

function isPrefetchInCooldown(key) {
  const last = lastPrefetchFailureAt.get(key) || 0;
  return Date.now() - last < PREFETCH_FAILURE_COOLDOWN_MS;
}

function loadAFK() {
  if (afkCache) return afkCache;
  const data = readJSON(AFK_PATH, {});
  afkCache = {
    afkUsers: data.afkUsers || {},
    moods: data.moods || {},
    defaultMoods: data.defaultMoods || {}
  };
  return afkCache;
}

function saveAFK(data) {
  afkCache = data;
  return writeJSON(AFK_PATH, data);
}

function getQueueKey(guildId, afkUserId, targetKey) {
  return `${guildId}:${afkUserId}:${targetKey}`;
}

function getQueue(guildId, afkUserId, targetKey) {
  const key = getQueueKey(guildId, afkUserId, targetKey);
  if (!replyQueue.has(key)) {
    replyQueue.set(key, []);
  }
  return replyQueue.get(key);
}

function clearQueue(guildId, afkUserId) {
  for (const key of replyQueue.keys()) {
    if (key.startsWith(`${guildId}:${afkUserId}:`)) {
      replyQueue.delete(key);
    }
  }
}

function setAFK(guildId, userId, reason = null, triggerMessageId = null) {
  const data = loadAFK();
  if (!data.afkUsers[guildId]) data.afkUsers[guildId] = {};
  data.afkUsers[guildId][userId] = {
    reason,
    since: Date.now(),
    mentions: [],
    triggerMessageId
  };
  saveAFK(data);
  return data.afkUsers[guildId][userId];
}

function clearAFK(guildId, userId) {
  const data = loadAFK();
  if (data.afkUsers[guildId]?.[userId]) {
    const afk = data.afkUsers[guildId][userId];
    delete data.afkUsers[guildId][userId];
    saveAFK(data);
    return afk;
  }
  return null;
}

function getAFK(guildId, userId) {
  const data = loadAFK();
  return data.afkUsers?.[guildId]?.[userId] || null;
}

function addMention(guildId, targetId, byId, byName, content, url) {
  const data = loadAFK();
  if (!data.afkUsers[guildId]?.[targetId]) return;
  const mention = { by: byId, byName, content, at: Date.now(), url };
  data.afkUsers[guildId][targetId].mentions = data.afkUsers[guildId][targetId].mentions || [];
  data.afkUsers[guildId][targetId].mentions.unshift(mention);
  if (data.afkUsers[guildId][targetId].mentions.length > 10) {
    data.afkUsers[guildId][targetId].mentions.pop();
  }
  saveAFK(data);
}

function setMood(guildId, ownerId, targetId, mood) {
  const data = loadAFK();
  if (!data.moods[guildId]) data.moods[guildId] = {};
  if (!data.moods[guildId][ownerId]) data.moods[guildId][ownerId] = {};
  if (mood === null || mood === undefined || String(mood).toLowerCase() === 'clear') {
    delete data.moods[guildId][ownerId][targetId];
    if (Object.keys(data.moods[guildId][ownerId]).length === 0) {
      delete data.moods[guildId][ownerId];
    }
  } else {
    data.moods[guildId][ownerId][targetId] = { mood: String(mood), updatedAt: Date.now() };
  }
  saveAFK(data);
}

function clearMood(guildId, ownerId, targetId) {
  const data = loadAFK();
  if (!data.moods[guildId]?.[ownerId]) return false;
  const existed = !!data.moods[guildId][ownerId][targetId];
  delete data.moods[guildId][ownerId][targetId];
  if (Object.keys(data.moods[guildId][ownerId]).length === 0) {
    delete data.moods[guildId][ownerId];
  }
  saveAFK(data);
  return existed;
}

function getMood(guildId, ownerId, targetId) {
  const data = loadAFK();
  return data.moods?.[guildId]?.[ownerId]?.[targetId]?.mood || null;
}

function getAllMoods(guildId, ownerId) {
  const data = loadAFK();
  return data.moods?.[guildId]?.[ownerId] || {};
}

function setDefaultMood(guildId, ownerId, mood) {
  const data = loadAFK();
  if (!data.defaultMoods[guildId]) data.defaultMoods[guildId] = {};
  if (mood === null || mood === undefined || String(mood).toLowerCase() === 'clear' || String(mood).toLowerCase() === 'none' || String(mood).toLowerCase() === 'off') {
    delete data.defaultMoods[guildId][ownerId];
  } else {
    data.defaultMoods[guildId][ownerId] = { mood: String(mood), updatedAt: Date.now() };
  }
  saveAFK(data);
}

function clearDefaultMood(guildId, ownerId) {
  const data = loadAFK();
  if (!data.defaultMoods[guildId]?.[ownerId]) return false;
  const existed = !!data.defaultMoods[guildId][ownerId];
  delete data.defaultMoods[guildId][ownerId];
  saveAFK(data);
  return existed;
}

function getDefaultMood(guildId, ownerId) {
  const data = loadAFK();
  return data.defaultMoods?.[guildId]?.[ownerId]?.mood || null;
}

function formatDuration(ms) {
  if (ms < 1000) return 'less than a second';
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

async function generateMoodRepliesBatch({ afkUser, reason, mood, count = 3, key }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return [];

  const moodInstructions = {
    roast: 'Write witty, playful roast/teasing replies. No slurs, no hate speech, keep it fun and lighthearted.',
    sweet: 'Write warm, affectionate, caring replies.',
    lovely: 'Write warm, affectionate, caring replies.',
    cold: 'Write cold, indifferent, brief replies.',
    hype: 'Write energetic, excited, hype replies.',
  };

  const moodInstruction = moodInstructions[String(mood).toLowerCase()] || `Write replies in a ${mood} tone.`;

  const prompt = `You are ${afkUser} who is currently AFK because: "${reason}".

${moodInstruction}

Write exactly ${count} DISTINCT, very short, punchy Discord replies (each 1 sentence, under 20 words) on behalf of ${afkUser} reacting to being pinged while AFK. Naturally weave in your AFK reason — e.g., if you're "sleeping", mention you're asleep/dreaming/in bed; if "gaming", mention you're in a match; if "working", mention you're busy. Keep each reply fresh and different. Separate replies with "|||". No quotes, no roleplay formatting, no numbering, just the raw reply text.`;

  try {
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.95,
          maxOutputTokens: 120,
          topP: 0.9,
        },
      },
      { timeout: 8000 }
    );

    const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) return [];

    const replies = text.split('|||').map(r => r.trim()).filter(r => r.length > 0);
    return replies.slice(0, count);
  } catch (error) {
    const detail = error.response?.data?.error?.message || error.message || String(error);
    if (key && isGeminiOverloaded(error)) recordPrefetchFailure(key);
    console.warn('[afk-ai batch fallback]:', detail);
    return [];
  }
}

async function prefetchMoodReplies(guildId, afkUserId, { reason, moods, defaultMood, client }) {
  const targets = new Set();

  for (const targetId of Object.keys(moods || {})) {
    targets.add(targetId);
  }

  if (defaultMood) {
    targets.add('default');
  }

  const targetKeys = Array.from(targets);

  for (let i = 0; i < targetKeys.length; i++) {
    const targetKey = targetKeys[i];
    const key = getQueueKey(guildId, afkUserId, targetKey);

    if (isPrefetchInCooldown(key)) continue;

    const mood = targetKey === 'default' ? defaultMood : moods?.[targetKey]?.mood;
    if (!mood) continue;

    const afkUser = client?.users?.cache?.get(afkUserId) || { username: 'User' };
    const queue = getQueue(guildId, afkUserId, targetKey);
    if (queue.length >= 3) continue;

    if (i > 0) {
      await new Promise(resolve => setTimeout(resolve, PREFETCH_STAGGER_MS));
    }

    const replies = await generateMoodRepliesBatch({ afkUser, reason, mood, count: 3, key });
    if (replies.length > 0) {
      queue.push(...replies);
    }
  }
}

function popQueuedMoodReply(guildId, afkUserId, pingerId) {
  const perUserMood = getMood(guildId, afkUserId, pingerId);
  const overallMood = getDefaultMood(guildId, afkUserId);
  const actualMood = perUserMood || overallMood;
  if (!actualMood) return null;
  const targetKeyResolved = perUserMood ? pingerId : (overallMood ? 'default' : null);
  if (!targetKeyResolved) return null;

  const queue = getQueue(guildId, afkUserId, targetKeyResolved);
  const reply = queue.shift();
  if (!reply) return null;

  if (queue.length < 2) {
    setTimeout(() => {
      const afk = getAFK(guildId, afkUserId);
      const moods = getAllMoods(guildId, afkUserId);
      const defaultMood = getDefaultMood(guildId, afkUserId);
      prefetchMoodReplies(guildId, afkUserId, { reason: afk?.reason || null, moods, defaultMood });
    }, 0);
  }

  return reply;
}

async function getInstantOrGenerateMoodReply({ guildId, afkUserId, pingerId, reason, durationText, pingerName, pingContent, mood, client }) {
  const perUserMood = getMood(guildId, afkUserId, pingerId);
  const overallMood = getDefaultMood(guildId, afkUserId);
  const actualMood = perUserMood || overallMood;
  const targetKeyResolved = perUserMood ? pingerId : (overallMood ? 'default' : null);

  if (actualMood && targetKeyResolved) {
    const queue = getQueue(guildId, afkUserId, targetKeyResolved);
    if (queue.length > 0) {
      const reply = queue.shift();
      
      if (queue.length < 2) {
          setTimeout(() => {
            const moods = getAllMoods(guildId, afkUserId);
            const defaultMood = getDefaultMood(guildId, afkUserId);
            prefetchMoodReplies(guildId, afkUserId, { reason, moods, defaultMood, client });
          }, 0);
      }
      
      return reply;
    }
  }

  if (actualMood) {
    return generateMoodReply({
      afkUser: client.users.cache.get(afkUserId) || { username: 'User' },
      reason: reason || 'AFK',
      durationText,
      pingerName,
      pingContent,
      mood: actualMood
    });
  }

  return null;
}

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
const GEMINI_TIMEOUT = 8000;

async function generateMoodReply({ afkUser, reason, durationText, pingerName, pingContent, mood }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return getStaticReply(mood);
  }

  const moodInstructions = {
    roast: 'Write a witty, playful roast/teasing reply. No slurs, no hate speech, keep it fun and lighthearted.',
    sweet: 'Write a warm, affectionate, caring reply.',
    lovely: 'Write a warm, affectionate, caring reply.',
    cold: 'Write a cold, indifferent, brief reply.',
    hype: 'Write an energetic, excited, hype reply.',
  };

  const moodInstruction = moodInstructions[String(mood).toLowerCase()] || `Write a reply in a ${mood} tone.`;

  const prompt = `You are ${afkUser} who is currently AFK because: "${reason}" (gone for ${durationText}).
${pingerName} just said: "${pingContent}"

${moodInstruction}

Write a VERY SHORT, punchy Discord reply (1-2 short sentences, max 25 words) on behalf of ${afkUser} reacting to what ${pingerName} said. Naturally weave in your AFK reason — e.g., if you're "sleeping", mention you're asleep/dreaming/in bed; if "gaming", mention you're in a match; if "working", mention you're busy. Keep it fresh, different every time, and in the exact requested mood. No quotes, no roleplay formatting, just the reply text.`;

  try {
    const response = await axios.post(
      `${GEMINI_URL}?key=${apiKey}`,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.9,
          maxOutputTokens: 80,
          topP: 0.9,
        },
      },
      { timeout: GEMINI_TIMEOUT }
    );

    const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) return text;
    console.warn('[afk-ai fallback]: empty response');
    return getStaticReply(mood);
  } catch (error) {
    const detail = error.response?.data?.error?.message || error.message || String(error);
    console.warn('[afk-ai fallback]:', detail);
    return getStaticReply(mood);
  }
}

function getStaticReply(mood) {
  const replies = {
    roast: [
      "Imagine pinging someone who's AFK. Couldn't be me.",
      "They're gone. You're still here pinging. One of you is winning.",
      "Bold of you to assume they'll read this anytime soon.",
    ],
    sweet: [
      "Aww, they're AFK right now but I'm sure they'll smile when they see this!",
      "They're away but thinking of you! 💕",
      "Missing them already? They'll be back soon~",
    ],
    lovely: [
      "Aww, they're AFK right now but I'm sure they'll smile when they see this!",
      "They're away but thinking of you! 💕",
      "Missing them already? They'll be back soon~",
    ],
    cold: [
      "They're AFK.",
      "Not here.",
      "Away.",
    ],
    hype: [
      "THEY'RE AFK BUT WHEN THEY RETURN IT'S GONNA BE LEGENDARY!",
      "AWAY MODE ACTIVATED! HYPE TRAIN DEPARTING!",
      "NOT HERE RIGHT NOW BUT THE ENERGY IS IMMACULATE!",
    ],
  };
  const moodReplies = replies[String(mood).toLowerCase()] || replies.roast;
  return moodReplies[Math.floor(Math.random() * moodReplies.length)];
}

module.exports = {
  loadAFK,
  saveAFK,
  setAFK,
  clearAFK,
  getAFK,
  addMention,
  setMood,
  clearMood,
  getMood,
  getAllMoods,
  setDefaultMood,
  clearDefaultMood,
  getDefaultMood,
  formatDuration,
  generateMoodReply,
  getInstantOrGenerateMoodReply,
  prefetchMoodReplies,
  popQueuedMoodReply,
  isPrefetchInCooldown,
  clearQueue,
  GEMINI_TIMEOUT,
};