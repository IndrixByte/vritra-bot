const { readJSON, writeJSON } = require('./storage.js');

const FILE = './data/gender_roles.json';

function load() {
  return readJSON(FILE, {});
}

function save(data) {
  writeJSON(FILE, data);
}

function getGenderConfig(guildId) {
  const data = load();
  return data[guildId] || { maleRoleId: null, femaleRoleId: null };
}

function setGenderRole(guildId, type, roleId) {
  const data = load();
  if (!data[guildId]) data[guildId] = { maleRoleId: null, femaleRoleId: null };
  if (type === 'male') data[guildId].maleRoleId = roleId;
  else if (type === 'female') data[guildId].femaleRoleId = roleId;
  save(data);
  return data[guildId];
}

function clearGenderConfig(guildId) {
  const data = load();
  delete data[guildId];
  save(data);
}

function getUserGender(member) {
  if (!member?.roles?.cache) return 'neutral';
  const config = member.guild ? getGenderConfig(member.guild.id) : { maleRoleId: null, femaleRoleId: null };
  if (config.femaleRoleId && member.roles.cache.has(config.femaleRoleId)) return 'female';
  if (config.maleRoleId && member.roles.cache.has(config.maleRoleId)) return 'male';

  const FEMALE = ['female', 'girl', 'she', '♀'];
  const MALE = ['male', 'boy', 'he', '♂'];
  const roles = member.roles.cache.map((r) => r.name.toLowerCase());
  for (const r of roles) {
    if (FEMALE.some((f) => r.includes(f))) return 'female';
  }
  for (const r of roles) {
    if (MALE.some((m) => r.includes(m))) return 'male';
  }
  return 'neutral';
}

module.exports = { getGenderConfig, setGenderRole, clearGenderConfig, getUserGender };
