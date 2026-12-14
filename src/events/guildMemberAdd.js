const { readJSON, writeJSON } = require('../utils/storage.js');
const raidShield = require('../services/raidShieldService.js');
const rolePersistService = require('../services/rolePersistService.js');

const JOIN_LEAVES_PATH = './data/join_leaves.json';

function appendJoinLeave(guildId, userId, type) {
  const data = readJSON(JOIN_LEAVES_PATH, {});
  const guildData = data[guildId] || {};
  const entries = (guildData[userId] || []).slice();
  entries.push({ type, at: Date.now() });
  guildData[userId] = entries.slice(-15);
  data[guildId] = guildData;
  writeJSON(JOIN_LEAVES_PATH, data);
}

module.exports = {
  name: 'guildMemberAdd',
  async execute(member) {
    if (!member.guild || member.user.bot) return;
    await raidShield.handleMemberJoin(member).catch(err => console.error('RaidShield join error:', err));
    await rolePersistService.restoreMemberRoles(member).catch(err => console.error('Role persist restore error:', err));
    try { appendJoinLeave(member.guild.id, member.id, 'join'); } catch (e) { console.error('join_leaves record error:', e); }
  }
};
