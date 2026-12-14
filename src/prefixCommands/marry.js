const { resolveMember, resolveUser } = require('../utils/resolve.js');
const { sendError, sendUsage } = require('../utils/ui.js');
const { loadMarriages, saveMarriages } = require('../utils/rpAnim.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

function resolveTarget(message, args, client) {
  if (message.reference?.messageId) {
    return message.channel.messages.fetch(message.reference.messageId).catch(() => null).then((ref) => ref?.author || null);
  }
  return null;
}

module.exports = {
  name: 'marry',
  description: 'Propose marriage to a user',
  usage: 'marry <@user|id>',
  async execute(message, args, client) {
    let a = [...args];
    if (a[0] && a[0].toLowerCase() === 'marry') a.shift();

    let target = await resolveTarget(message, args, client);
    if (!target) {
      const q = a.join(' ').trim();
      if (q) {
        const member = message.guild ? await resolveMember(message.guild, q).catch(() => null) : null;
        target = member ? member.user : await resolveUser(client, message.guild, q).catch(() => null);
      }
    }
    if (!target) return sendUsage(message, 'marry <@user|id>');
    if (target.id === message.author.id) return sendError(message, 'Marry', "You can't marry yourself.");

    const marriages = loadMarriages();
    if (marriages[message.author.id]) return sendError(message, 'Marry', 'You are already married.');
    if (marriages[target.id]) return sendError(message, 'Marry', 'They are already married.');

    const embed = new EmbedBuilder().setColor(0x2B2D31).setTitle('💍 Proposal').setDescription(`${message.author} proposes to ${target}!`);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('accept').setLabel('Accept').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('decline').setLabel('Decline').setStyle(ButtonStyle.Danger),
    );
    const msg = await message.channel.send({ content: `${target}`, embeds: [embed], components: [row] });

    const collector = msg.createMessageComponentCollector({ time: 60000 });
    collector.on('collect', async (i) => {
      if (i.user.id !== target.id) { await i.reply({ content: 'Only the target can respond.', ephemeral: true }); return; }
      if (i.customId === 'accept') {
        marriages[message.author.id] = { partnerId: target.id, date: new Date().toISOString() };
        marriages[target.id] = { partnerId: message.author.id, date: new Date().toISOString() };
        saveMarriages(marriages);
        await i.update({ content: 'Accepted! 💍', components: [] });
      } else {
        await i.update({ content: 'Declined.', components: [] });
      }
      collector.stop();
    });
    collector.on('end', async (collected, reason) => {
      if (reason === 'time') {
        await msg.edit({ content: 'Proposal expired.', components: [] }).catch(() => {});
      }
    });
    return msg;
  },
};
