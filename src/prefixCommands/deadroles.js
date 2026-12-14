const { hasPermission } = require('../utils/checkPerms.js');
const { COLORS, brandEmbed, sendError } = require('../utils/ui.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const DANGEROUS_PERMS = ['Administrator', 'ManageGuild', 'ManageRoles', 'BanMembers', 'KickMembers', 'ManageWebhooks'];

module.exports = {
  name: 'deadroles',
  aliases: ['dr', 'cleanroles'],
  description: 'Scan for empty roles, duplicate names, risky perms',
  usage: 'deadroles [purge]',
  permissions: 'ManageRoles',
  async execute(message, args, client) {
    if (!message.guild) return;

    if (!hasPermission(message, 'ManageRoles')) {
      return sendError(message, 'Missing Permission', 'You need Manage Roles permission.');
    }

    await message.guild.members.fetch().catch(() => {});

    const roles = [...message.guild.roles.cache.values()].filter(r => r.id !== message.guild.id);
    const botHighest = message.guild.members.me?.roles.highest.position ?? 0;

    const emptyRoles = roles.filter(r => !r.managed && r.members.size === 0);
    const deletableEmpty = emptyRoles.filter(r => r.position < botHighest);

    const nameCounts = new Map();
    for (const r of roles) {
      const key = r.name.toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
    }
    const duplicates = [...nameCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([name, count]) => `\`${name}\` (×${count})`);

    const riskyEmpty = emptyRoles.filter(r => DANGEROUS_PERMS.some(p => r.permissions.has(p)));

    if (args[0]?.toLowerCase() === 'purge') {
      if (deletableEmpty.length === 0) {
        return sendError(message, 'Nothing to Purge', 'No deletable empty roles found below my highest role.');
      }

      const confirmEmbed = new EmbedBuilder()
        .setTitle('⚠︎ Purge Empty Roles?')
        .setColor(COLORS.deepRed)
        .setDescription(
          `Found **${deletableEmpty.length}** empty non-managed role(s) below my highest role:\n` +
          deletableEmpty.slice(0, 15).map(r => `• ${r.name}`).join('\n') +
          (deletableEmpty.length > 15 ? `\n...and ${deletableEmpty.length - 15} more` : '')
        );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('dr_confirm').setLabel(`Delete ${deletableEmpty.length} Role(s)`).setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('dr_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary)
      );

      const msg = await message.reply({ embeds: [brandEmbed(confirmEmbed, client)], components: [row] }).catch(() => null);
      if (!msg) return;

      const collector = msg.createMessageComponentCollector({
        time: 30000,
        max: 1
      });

      collector.on('collect', async (i) => {
        try {
          if (i.user.id !== message.author.id) {
            await i.reply({ content: 'Only the command author can use these buttons.', ephemeral: true }).catch(() => {});
            return;
          }

          await i.deferUpdate().catch(() => {});

          if (i.customId === 'dr_cancel') {
            await i.editReply({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> Cancelled.').setColor(COLORS.darkGray), client)], components: [] });
            return;
          }

          let deleted = 0;
          for (const r of deletableEmpty) {
            await r.delete(`Deadroles purge by ${message.author.tag}`).then(() => { deleted++; }).catch(() => {});
          }
          await msg.edit({
            embeds: [brandEmbed(new EmbedBuilder().setDescription(`> ✓ **Purged Empty Roles**\n> Deleted **${deleted}** of ${deletableEmpty.length} empty role(s).`).setColor(COLORS.blurple), client)],
            components: []
          });
        } catch (err) {
          console.error('Deadroles collector error:', err);
        }
      });

      collector.on('end', (_, reason) => {
        if (reason === 'time') {
          msg.edit({ embeds: [brandEmbed(new EmbedBuilder().setDescription('> ⌁ Timed out.').setColor(COLORS.darkGray), client)], components: [] }).catch(() => {});
        }
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(`⛨ Dead Roles Audit — ${message.guild.name}`)
      .setColor(COLORS.blurple)
      .addFields(
        {
          name: `Empty Roles (${emptyRoles.length})`,
          value: emptyRoles.slice(0, 15).map(r => `• ${r.name}`).join('\n') || 'None',
          inline: false
        },
        {
          name: `Duplicate Names (${duplicates.length})`,
          value: duplicates.slice(0, 10).join(', ') || 'None',
          inline: false
        },
        {
          name: `Empty Roles With Dangerous Perms (${riskyEmpty.length})`,
          value: riskyEmpty.slice(0, 10).map(r => `• ${r.name}`).join('\n') || 'None',
          inline: false
        }
      )
      .setFooter({ text: deletableEmpty.length > 0 ? `Run 'deadroles purge to delete ${deletableEmpty.length} empty role(s)` : 'Server roles look clean' });

    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};
