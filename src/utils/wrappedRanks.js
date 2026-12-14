const activityService = require('../services/activityService.js');

function getWrappedTier(messagesCount, rank) {
  const msgs = messagesCount || 0;
  const r = rank || 0;
  if (r === 1) return { name: 'Sovereign', color: '#FACC15' };
  if (r <= 5 || msgs >= 2500) return { name: 'Apex', color: '#EC4899' };
  if (msgs >= 1000) return { name: 'Veteran', color: '#9B87F5' };
  if (msgs >= 500) return { name: 'Regular', color: '#38BDF8' };
  if (msgs >= 100) return { name: 'Active', color: '#10B981' };
  return { name: 'Lurker', color: '#9CA3AF' };
}

function nextTierThreshold(messagesCount, rank) {
  const msgs = messagesCount || 0;
  const r = rank || 0;
  if (r === 1) return null;
  if (r <= 5 || msgs >= 2500) return null;
  if (msgs < 100) return { name: 'Active', need: 100 - msgs };
  if (msgs < 500) return { name: 'Regular', need: 500 - msgs };
  if (msgs < 1000) return { name: 'Veteran', need: 1000 - msgs };
  if (msgs < 2500) return { name: 'Apex', need: 2500 - msgs };
  return null;
}

const TIERS = [
  { name: 'Sovereign', color: '#FACC15', req: 'Rank #1' },
  { name: 'Apex', color: '#EC4899', req: 'Top 5 or 2,500+ msgs' },
  { name: 'Veteran', color: '#9B87F5', req: '1,000+ msgs' },
  { name: 'Regular', color: '#38BDF8', req: '500+ msgs' },
  { name: 'Active', color: '#10B981', req: '100+ msgs' },
  { name: 'Lurker', color: '#9CA3AF', req: '< 100 msgs' },
];

module.exports = { getWrappedTier, nextTierThreshold, TIERS };