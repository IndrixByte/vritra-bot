const crypto = require('crypto');
const fs = require('fs');
const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, sendError, brandEmbed } = require('../utils/ui.js');
const { EmbedBuilder } = require('discord.js');
const guard = require('../utils/guard.js');

module.exports = {
  name: 'guard',
  aliases: [],
  description: 'Manage the image guard list',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageGuild')) {
      return sendError(message, 'Missing Permission', 'You need Manage Guild permission.');
    }

    const subcommand = (args[0] || 'list').toLowerCase();

    if (subcommand === 'add') {
      let imageUrl = args[1] && /^https?:\/\//i.test(args[1]) ? args[1] : null;
      const reason = imageUrl ? args.slice(2).join(' ') : args.slice(1).join(' ');

      let source = message.attachments.first();
      if (!source && message.reference) {
        try {
          const referenced = await message.fetchReference();
          source = referenced.attachments.first();
          if (!imageUrl) imageUrl = referenced.attachments.first()?.url;
        } catch {
          source = null;
        }
      }

      if (!source && imageUrl) {
        source = { url: imageUrl };
      }

      if (!source || !source.url) {
        return sendError(message, 'Invalid Usage', 'Usage: `guard add <image-url> [reason]` or attach/reply to an image.');
      }

      let imagePath = null;
      try {
        imagePath = await guard.downloadToTemp(source.url);
      } catch (error) {
        console.error('Guard download error:', error);
        return sendError(message, 'Download Failed', 'Failed to download that image.');
      }

      let regions;
      try {
        regions = await guard.dHashRegions(imagePath);
      } catch (error) {
        console.error('Guard hash error:', error);
        return sendError(message, 'Processing Failed', 'Failed to process that image.');
      } finally {
        if (imagePath && fs.existsSync(imagePath)) {
          fs.unlink(imagePath, () => {});
        }
      }

      const entry = {
        id: crypto.randomUUID(),
        name: source.name || 'guard-image',
        hash: regions[0].hash,
        regions,
        reason: reason || null,
        addedBy: message.author.id,
        createdAt: Date.now()
      };

      guard.addGuard(message.guild.id, entry);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Image Added to Guard**\n> Added image to guard list (\`${entry.id}\`).`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'remove') {
      const id = args[1];
      if (!id) {
        return sendError(message, 'Invalid Usage', 'Usage: `guard remove <id>`');
      }

      const guards = guard.removeGuard(message.guild.id, id);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription(`> ✓ **Guard Removed**\n> Removed guard \`${id}\`. ${guards.length} guard(s) remaining.`)
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    if (subcommand === 'clear') {
      guard.clearGuards(message.guild.id);
      const embed = brandEmbed(new EmbedBuilder(), client)
        .setDescription('> ✓ **Guard List Cleared**\n> Cleared the guard list.')
        .setColor(COLORS.blurple);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const { guards } = guard.loadGuards(message.guild.id);
    if (guards.length === 0) {
    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription('> No guards configured.')
      .setColor(COLORS.blurple);
    return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const shown = guards.slice(0, 25);
    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription(`> **Guard List (${guards.length})**${guards.length > 25 ? ' — showing first 25' : ''}`)
      .setColor(COLORS.blurple)
      .addFields(
        shown.map(g => ({
          name: `\`${g.id}\``,
          value: `${g.name}${g.reason ? ` — ${g.reason}` : ''} (by <@${g.addedBy}>)`,
          inline: true
        }))
      );

    return message.reply({ embeds: [embed] }).catch(() => {});
  }
};