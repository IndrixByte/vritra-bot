const { isOwner, getOwnerIds, writeJSON } = require('../utils/checkPerms.js');
const { readJSON } = require('../utils/storage.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');

const ABSOLUTES_PATH = './data/absolutes.json';

function loadAbsolutes() {
  const data = readJSON(ABSOLUTES_PATH, {});
  const ids = new Set();
  if (Array.isArray(data)) {
    data.forEach(id => ids.add(String(id)));
  } else if (data && typeof data === 'object') {
    const list = data.ids || data.owners || data.absolutes;
    if (Array.isArray(list)) list.forEach(id => ids.add(String(id)));
    else Object.keys(data).forEach(key => ids.add(String(key)));
  }
  return ids;
}

function saveAbsolutes(ids) {
  return writeJSON(ABSOLUTES_PATH, { ids: [...ids] });
}

function getEnvOwnerIds() {
  const env = process.env.OWNER_IDS || process.env.OWNER_ID || '';
  return env.split(',').map(s => s.trim()).filter(Boolean);
}

module.exports = {
  name: 'owner',
  aliases: ['owners'],
  description: 'Manage bot owners (Bot Owner only)',
  usage: 'owner <add|remove|list> [@user|id]',
  permissions: 'Bot Owner',
  async execute(message, args, client) {
    if (!isOwner(message.author.id)) {
      return;
    }

    const sub = args[0]?.toLowerCase();

    if (!sub || sub === 'list') {
      const envIds = getEnvOwnerIds();
      const absoluteIds = loadAbsolutes();
      const allIds = new Set([...envIds, ...absoluteIds]);

      const lines = [];
      if (envIds.length > 0) {
        lines.push('**From .env (immutable):**');
        for (const id of envIds) {
          try {
            const user = await client.users.fetch(id).catch(() => null);
            lines.push(`  \`${id}\` ${user ? `— ${user.tag}` : ''}`);
          } catch {
            lines.push(`  \`${id}\``);
          }
        }
      }

      if (absoluteIds.size > 0) {
        lines.push('\n**From data/absolutes.json (manageable):**');
        for (const id of absoluteIds) {
          try {
            const user = await client.users.fetch(id).catch(() => null);
            lines.push(`  \`${id}\` ${user ? `— ${user.tag}` : ''}`);
          } catch {
            lines.push(`  \`${id}\``);
          }
        }
      }

      if (lines.length === 0) {
        lines.push('No owners configured.');
      }

      const embed = new EmbedBuilder()
        .setTitle('⌁ Bot Owners')
        .setDescription(lines.join('\n'))
        .setColor(COLORS.blurple)
        .setFooter({ text: `Total: ${allIds.size}` });
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'add') {
      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) {
        return sendError(message, 'Invalid Usage', 'Usage: `owner add <@user|id>`');
      }

      const absoluteIds = loadAbsolutes();
      const envIds = new Set(getEnvOwnerIds());

      if (absoluteIds.has(target.id) || envIds.has(target.id)) {
        const embed = new EmbedBuilder()
          .setDescription(`> ℹ **Already an Owner**\n> ${target.tag} (\`${target.id}\`) already has owner authority.`)
          .setColor(COLORS.blurple);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }

      absoluteIds.add(target.id);
      saveAbsolutes(absoluteIds);

      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Owner Added**\n> ${target.tag} (\`${target.id}\`) now has full Bot Owner authority.`)
        .setColor(COLORS.green);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (sub === 'remove' || sub === 'del' || sub === 'delete') {
      const target = await resolveUser(client, message.guild, args[1]);
      if (!target) {
        return sendError(message, 'Invalid Usage', 'Usage: `owner remove <@user|id>`');
      }

      const envIds = new Set(getEnvOwnerIds());
      if (envIds.has(target.id)) {
        return sendError(message, 'Cannot Remove', 'Cannot remove owners defined in .env (immutable).');
      }

      if (target.id === message.author.id) {
        return sendError(message, 'Cannot Remove', 'You cannot remove yourself.');
      }

      const absoluteIds = loadAbsolutes();
      if (!absoluteIds.has(target.id)) {
        return sendError(message, 'Not Found', 'That user is not in the manageable owners list.');
      }

      absoluteIds.delete(target.id);
      saveAbsolutes(absoluteIds);

      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Owner Removed**\n> ${target.tag} (\`${target.id}\`) no longer has Bot Owner authority.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    return sendError(message, 'Invalid Subcommand', 'Use `owner <add|remove|list> [@user|id]`');
  }
};