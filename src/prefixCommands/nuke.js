const { hasPermission } = require('../utils/checkPerms.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const DEEP_RED = 0xa83232;
const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'nuke',
  aliases: [],
  description: 'Nuke a channel (prank)',
  permissions: 'ManageChannels',
  async execute(message, args, client) {
    if (!hasPermission(message, 'ManageChannels')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Channels permission.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const channel = message.mentions.channels.first() || message.channel;
    const reason = args.slice(1).join(' ') || 'No reason';

    const confirmEmbed = new EmbedBuilder()
      .setDescription(`> ⚠︎ **NUKE CONFIRMATION**\n> Are you sure you want to nuke **#${channel.name}**?\n> Reason: ${reason}`)
      .setColor(DEEP_RED);

    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('nuke_confirm')
          .setLabel('CONFIRM NUKE')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId('nuke_cancel')
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );

    const msg = await message.reply({ embeds: [brandEmbed(confirmEmbed, client)], components: [row] }).catch(() => null);
    if (!msg) return;

    const collector = msg.createMessageComponentCollector({ time: 30000 });

    collector.on('collect', async (i) => {
      try {
        if (i.user.id !== message.author.id) {
          await i.reply({ content: 'Only the command author can use these buttons.', ephemeral: true }).catch(() => {});
          return;
        }

        if (i.customId === 'nuke_cancel') {
          await i.update({ content: '> Nuke cancelled.', embeds: [], components: [] });
          return;
        }

        await i.update({ content: '> Initiating nuke sequence...', embeds: [], components: [] });

        const progressMsg = await message.channel.send('> 💥 **NUKE IN PROGRESS**\n> [░░░░░░░░░░] 0%');

        let percent = 0;
        const interval = setInterval(async () => {
          if (percent >= 99) {
            clearInterval(interval);
            await new Promise(r => setTimeout(r, 3000));
            const finalEmbed = new EmbedBuilder()
              .setDescription('> 💥 **NUKE COMPLETE**\n> [██████████] 100%\n> \n> You got pranked, lil bro')
              .setColor(BLURPLE);
            await progressMsg.edit({ content: '', embeds: [brandEmbed(finalEmbed, client)] }).catch(() => {});
            return;
          }
          percent += 10;
          if (percent > 99) percent = 99;
          const bars = '█'.repeat(Math.floor(percent / 10));
          const empty = '░'.repeat(10 - Math.floor(percent / 10));
          await progressMsg.edit(`> 💥 **NUKE IN PROGRESS**\n> [${bars}${empty}] ${percent}%`).catch(() => {});
        }, 500);
      } catch (error) {
        console.error('Nuke collector error:', error);
      }
    });

    collector.on('end', async (collected, reason) => {
      if (reason === 'time') {
        const embed = new EmbedBuilder()
          .setDescription('> ⌁ **Nuke confirmation timed out.**')
          .setColor(ERROR_COLOR);
        await msg.edit({ content: '', embeds: [brandEmbed(embed, client)], components: [] }).catch(() => {});
      }
    });
  },
  preview: async (message, client) => {
    const channel = message.channel;
    const reason = 'No reason';
    const confirmEmbed = new EmbedBuilder()
      .setDescription(`> ⚠︎ **NUKE CONFIRMATION**\n> Are you sure you want to nuke **#${channel.name}**?\n> Reason: ${reason}`)
      .setColor(0xa83232);
    const actionRow = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId('nuke_confirm')
          .setLabel('CONFIRM NUKE')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId('nuke_cancel')
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );
    return { embeds: [brandEmbed(confirmEmbed, client)], components: [actionRow] };
  },
};
