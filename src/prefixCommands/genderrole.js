const { EmbedBuilder } = require('discord.js');
const { readJSON, writeJSON } = require('../utils/storage.js');
const { hasPermission } = require('../utils/checkPerms.js');
const { sendError, sendUsage, sendAction, brandEmbed } = require('../utils/ui.js');

const FILE = './data/gender_roles.json';

function load() {
  return readJSON(FILE, {});
}

function save(data) {
  writeJSON(FILE, data);
}

function getGenderConfig(guildId) {
  const data = load();
  const entry = data[guildId] || {};
  const maleRoleIds = Array.isArray(entry.maleRoleIds)
    ? [...new Set(entry.maleRoleIds.filter(Boolean))]
    : entry.maleRoleId
    ? [entry.maleRoleId]
    : [];
  const femaleRoleIds = Array.isArray(entry.femaleRoleIds)
    ? [...new Set(entry.femaleRoleIds.filter(Boolean))]
    : entry.femaleRoleId
    ? [entry.femaleRoleId]
    : [];
  const ageRoleIds = Array.isArray(entry.ageRoleIds)
    ? [...new Set(entry.ageRoleIds.filter(Boolean))]
    : [entry.age1314RoleId, entry.age1517RoleId, entry.age18PlusRoleId, entry.adultRoleId].filter(Boolean);

  return {
    maleRoleId: maleRoleIds[0] || null,
    femaleRoleId: femaleRoleIds[0] || null,
    maleRoleIds,
    femaleRoleIds,
    ageRoleIds,
  };
}

function detectGenderFromRoleName(roleName) {
  const n = String(roleName || '').toLowerCase();
  if (/(?:female|girl|woman|she|♀|\bf\b)/i.test(n)) return 'female';
  if (/(?:male|boy|man|he|♂|\bm\b)/i.test(n)) return 'male';
  return null;
}

function setGenderRole(guildId, type, roleId) {
  const data = load();
  const cfg = getGenderConfig(guildId);
  if (type === 'male' && !cfg.maleRoleIds.includes(roleId)) cfg.maleRoleIds.push(roleId);
  if (type === 'female' && !cfg.femaleRoleIds.includes(roleId)) cfg.femaleRoleIds.push(roleId);
  data[guildId] = {
    maleRoleId: cfg.maleRoleIds[0] || null,
    femaleRoleId: cfg.femaleRoleIds[0] || null,
    maleRoleIds: cfg.maleRoleIds,
    femaleRoleIds: cfg.femaleRoleIds,
    ageRoleIds: cfg.ageRoleIds,
  };
  save(data);
  return getGenderConfig(guildId);
}

function addGenderRole(guildId, role, explicitType = null) {
  const type = explicitType || detectGenderFromRoleName(role?.name);
  if (!type) {
    return {
      error: `Could not tell if **${role?.name || 'that role'}** is Male or Female. Name it Male/Female or use \`'genderrole male @Role\` / \`'genderrole female @Role\`.`,
    };
  }
  const cfg = setGenderRole(guildId, type, role.id);
  return { type, config: cfg };
}

function removeGenderRole(guildId, roleId) {
  const data = load();
  const cfg = getGenderConfig(guildId);
  const hadMale = cfg.maleRoleIds.includes(roleId);
  const hadFemale = cfg.femaleRoleIds.includes(roleId);
  cfg.maleRoleIds = cfg.maleRoleIds.filter((id) => id !== roleId);
  cfg.femaleRoleIds = cfg.femaleRoleIds.filter((id) => id !== roleId);
  data[guildId] = {
    maleRoleId: cfg.maleRoleIds[0] || null,
    femaleRoleId: cfg.femaleRoleIds[0] || null,
    maleRoleIds: cfg.maleRoleIds,
    femaleRoleIds: cfg.femaleRoleIds,
    ageRoleIds: cfg.ageRoleIds,
  };
  save(data);
  return { removed: hadMale || hadFemale, config: getGenderConfig(guildId) };
}

function addAgeRole(guildId, roleId) {
  const data = load();
  const cfg = getGenderConfig(guildId);
  if (!cfg.ageRoleIds.includes(roleId)) cfg.ageRoleIds.push(roleId);
  data[guildId] = {
    maleRoleId: cfg.maleRoleId,
    femaleRoleId: cfg.femaleRoleId,
    maleRoleIds: cfg.maleRoleIds,
    femaleRoleIds: cfg.femaleRoleIds,
    ageRoleIds: cfg.ageRoleIds,
  };
  save(data);
  return getGenderConfig(guildId);
}

function removeAgeRole(guildId, roleId) {
  const data = load();
  const cfg = getGenderConfig(guildId);
  const existed = cfg.ageRoleIds.includes(roleId);
  cfg.ageRoleIds = cfg.ageRoleIds.filter((id) => id !== roleId);
  data[guildId] = {
    maleRoleId: cfg.maleRoleId,
    femaleRoleId: cfg.femaleRoleId,
    maleRoleIds: cfg.maleRoleIds,
    femaleRoleIds: cfg.femaleRoleIds,
    ageRoleIds: cfg.ageRoleIds,
  };
  save(data);
  return { removed: existed, config: getGenderConfig(guildId) };
}

function clearGenderConfig(guildId) {
  const data = load();
  delete data[guildId];
  save(data);
}

function getUserGender(member) {
  if (!member?.roles?.cache) return 'neutral';
  const config = member.guild ? getGenderConfig(member.guild.id) : { maleRoleIds: [], femaleRoleIds: [] };
  if (config.femaleRoleIds.some((id) => member.roles.cache.has(id))) return 'female';
  if (config.maleRoleIds.some((id) => member.roles.cache.has(id))) return 'male';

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

function getUserAgeGroup(member) {
  if (!member?.roles?.cache) return null;
  const config = member.guild ? getGenderConfig(member.guild.id) : { ageRoleIds: [] };

  if (config.ageRoleIds.length > 0) {
    for (const id of config.ageRoleIds) {
      if (member.roles.cache.has(id)) return `role:${id}`;
    }
    return null;
  }

  for (const role of member.roles.cache.values()) {
    if (!role || role.id === member.guild?.id || role.name === '@everyone') continue;
    const name = String(role.name || '').toLowerCase();

    if (/13\s*[-–—/]\s*14/.test(name)) return '13-14';
    if (/15\s*[-–—/]\s*17|16\s*[-–—/]\s*17/.test(name)) return '15-17';
    if (/(?:18\+|19\+|20\+|21\+|\badult\b|\badults\b|\bover\s*18\b)/i.test(name) && !/under\s*18|not\s*18\+/i.test(name)) {
      return '18+';
    }

    const numMatch = name.match(/\b(1[3-9]|2[0-9])\b/);
    if (numMatch) {
      const age = parseInt(numMatch[1], 10);
      if (age >= 13 && age <= 14) return '13-14';
      if (age >= 15 && age <= 17) return '15-17';
      if (age >= 18) return '18+';
    }
  }
  return null;
}

function resolveGuildRole(guild, rawArg, message) {
  const mentioned = message.mentions?.roles?.first();
  if (mentioned) return mentioned;
  if (!rawArg) return null;
  const cleanId = String(rawArg).replace(/[<@&>]/g, '').trim();
  if (/^\d{17,20}$/.test(cleanId)) {
    return guild.roles.cache.get(cleanId) || null;
  }
  const q = String(rawArg).toLowerCase().trim();
  return (
    guild.roles.cache.find((r) => r.name.toLowerCase() === q) ||
    guild.roles.cache.find((r) => r.name.toLowerCase().includes(q)) ||
    null
  );
}

const AGE_CMDS = new Set(['agerole', 'setage', 'ageroles']);

module.exports = {
  name: 'genderrole',
  aliases: ['setgender', 'sexrole', 'gr', 'soulmateconfig', 'smconfig', 'agerole', 'ageroles', 'setage'],
  description: 'Add or remove gender and age roles for soulmate & other commands',
  usage: 'genderrole <add|remove|clear> [@role]  |  agerole <add|remove|clear> [@role]',
  permissions: 'ManageRoles',
  getGenderConfig,
  setGenderRole,
  addGenderRole,
  removeGenderRole,
  addAgeRole,
  removeAgeRole,
  clearGenderConfig,
  getUserGender,
  getUserAgeGroup,
  async execute(message, args, client, commandName) {
    if (!message.guild) return;
    if (!hasPermission(message, ['Administrator', 'ManageGuild', 'ManageRoles'])) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles or Administrator permission.');
    }

    const rawCmd = (commandName || message.content.slice(1).trim().split(/\s+/)[0] || 'genderrole').toLowerCase();
    const isAgeMode = AGE_CMDS.has(rawCmd);

    const a = [...args];
    if (a[0] && ['genderrole', 'setgender', 'sexrole', 'gr', 'soulmateconfig', 'smconfig', 'agerole', 'ageroles', 'setage'].includes(a[0].toLowerCase())) {
      a.shift();
    }

    const sub = (a[0] || '').toLowerCase();

    if (!sub || sub === 'view' || sub === 'list' || sub === 'status') {
      const cfg = getGenderConfig(message.guild.id);
      const fmtList = (ids) => (ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : '*None (auto-detect)*');
      const embed = new EmbedBuilder()
        .setTitle('Gender & Age Role Config')
        .setDescription(
          [
            `**Male Roles:** ${fmtList(cfg.maleRoleIds)}`,
            `**Female Roles:** ${fmtList(cfg.femaleRoleIds)}`,
            `**Age Roles:** ${fmtList(cfg.ageRoleIds)}`,
          ].join('\n')
        )
        .addFields({
          name: 'Commands',
          value: [
            "`'genderrole add @role` / `'genderrole remove @role`",
            "`'agerole add @role` / `'agerole remove @role`",
            "`'genderrole clear`",
          ].join('\n'),
        });
      return message.reply({ embeds: [brandEmbed(embed, client)], allowedMentions: { parse: [], repliedUser: false } }).catch(() => {});
    }

    if (sub === 'clear' || sub === 'reset') {
      clearGenderConfig(message.guild.id);
      return sendAction(message, 'Cleared gender & age role config.');
    }

    if (sub === 'add' || sub === 'remove' || sub === 'rm' || sub === 'del') {
      const roleArg = a.slice(1).join(' ');
      const role = resolveGuildRole(message.guild, roleArg, message);
      if (!role) {
        return sendError(message, 'Role Not Found', 'Mention a valid role or provide its role ID / name.');
      }

      const isRemove = sub !== 'add';
      if (isAgeMode) {
        if (isRemove) {
          const res = removeAgeRole(message.guild.id, role.id);
          if (!res.removed) return sendError(message, 'Not Configured', `${role} is not in the age roles list.`);
          return sendAction(message, `Removed ${role} from **Age Roles**.`);
        }
        addAgeRole(message.guild.id, role.id);
        return sendAction(message, `Added ${role} to **Age Roles**.`);
      }

      if (isRemove) {
        const res = removeGenderRole(message.guild.id, role.id);
        if (!res.removed) return sendError(message, 'Not Configured', `${role} is not in the gender roles list.`);
        return sendAction(message, `Removed ${role} from **Gender Roles**.`);
      }

      const res = addGenderRole(message.guild.id, role);
      if (res.error) return sendError(message, 'Could Not Detect Gender', res.error);
      return sendAction(message, `Added ${role} as **${res.type === 'male' ? 'Male' : 'Female'}** gender role.`);
    }

    if (['male', 'm', 'boy', 'female', 'f', 'girl'].includes(sub)) {
      const type = ['male', 'm', 'boy'].includes(sub) ? 'male' : 'female';
      const role = resolveGuildRole(message.guild, a.slice(1).join(' '), message);
      if (!role) return sendError(message, 'Role Not Found', 'Mention a valid role or provide its role ID / name.');
      addGenderRole(message.guild.id, role, type);
      return sendAction(message, `Added ${role} as **${type === 'male' ? 'Male' : 'Female'}** gender role.`);
    }

    return sendUsage(
      message,
      isAgeMode ? 'agerole <add|remove|clear> [@role]' : 'genderrole <add|remove|clear> [@role]',
      isAgeMode ? 'agerole add @18+' : 'genderrole add @Male'
    );
  },
};