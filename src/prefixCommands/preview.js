const { EmbedBuilder } = require('discord.js');
const { isOwner } = require('../utils/checkPerms.js');
const { brandEmbed } = require('../utils/ui.js');

const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'preview',
  aliases: [],
  description: 'Preview command UI',
  async execute(message, args, client) {
    if (!isOwner(message.author.id)) {
      const embed = new EmbedBuilder()
        .setDescription('> ✕ **Access Denied**')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const target = (args[0]?.toLowerCase() === 'preview' ? args[1] : args[0])?.toLowerCase();

    if (target === 'escalation' || target === 'alert' || target === 'privesc') {
      const { buildEscalationAlertEmbed } = require('../events/auditLog.js');
      const embed = buildEscalationAlertEmbed({
        guild: message.guild,
        executorTag: 'zenithfelix',
        targetLabel: 'xzvxzvzxvx',
        permsList: 'BanMembers',
        roleName: 'Celestial Executioner',
        client
      });
      return message.reply({ embeds: [embed] }).catch(() => {});
    }

    const commandName = args[0]?.toLowerCase();
    console.log('PREVIEW', commandName, client.prefixCommands.has(commandName));
    let command = client.prefixCommands.get(commandName);
    if (!command) {
      for (const cmd of client.prefixCommands.values()) {
        if (cmd.name === commandName || (Array.isArray(cmd.aliases) && cmd.aliases.includes(commandName))) {
          command = cmd;
          break;
        }
      }
    }
    if (!command || typeof command.preview !== 'function') {
      const embed = new EmbedBuilder()
        .setColor(ERROR_COLOR)
        .setDescription('✕ **Error**\n> No preview available for that command.');
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const previewData = await command.preview(message, client);
    return message.reply({ embeds: previewData.embeds.map(e => brandEmbed(e, client)), components: previewData.components || [] }).catch(() => {});
  }
};
