const { readJSON, writeJSON } = require('../utils/storage.js');
const { EmbedBuilder } = require('discord.js');
const { brandEmbed } = require('../utils/ui.js');

const BLURPLE = 0x5865f2;
const ERROR_COLOR = 0xED4245;

module.exports = {
  name: 'ppanicconfig',
  aliases: ['panicconfig'],
  description: 'Configure panic trivia settings',
  permissions: 'ManageGuild',
  async execute(message, args, client) {
    if (!message.member.permissions.has('ManageGuild')) {
      const embed = new EmbedBuilder()
        .setDescription('> ✗ **Missing Permission**\n> You need Manage Server permission.')
        .setColor(ERROR_COLOR);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const subcommand = args[0]?.toLowerCase();
    const config = readJSON('./data/ppanic_config.json', {});
    const guildConfig = config[message.guild.id] || { questions: [], lobbyTime: 15, questionTime: 10, rounds: 5 };

    if (!subcommand || subcommand === 'show' || subcommand === 'status') {
      const embed = new EmbedBuilder()
        .setDescription('> **Panic Trivia Configuration**')
        .setColor(BLURPLE)
        .addFields(
          { name: 'Custom Questions', value: guildConfig.questions.length.toString(), inline: true },
          { name: 'Lobby Time', value: `${guildConfig.lobbyTime}s`, inline: true },
          { name: 'Question Time', value: `${guildConfig.questionTime}s`, inline: true },
          { name: 'Rounds', value: guildConfig.rounds.toString(), inline: true }
        );
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'lobbytime') {
      const time = parseInt(args[1]);
      if (isNaN(time) || time < 5 || time > 60) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Value**\n> Usage: `ppanicconfig lobbytime <5-60>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildConfig.lobbyTime = time;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/ppanic_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Lobby Time Updated**\n> Set to ${time} seconds`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'questiontime' || subcommand === 'qtime') {
      const time = parseInt(args[1]);
      if (isNaN(time) || time < 5 || time > 30) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Value**\n> Usage: `ppanicconfig questiontime <5-30>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildConfig.questionTime = time;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/ppanic_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Question Time Updated**\n> Set to ${time} seconds`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'rounds') {
      const rounds = parseInt(args[1]);
      if (isNaN(rounds) || rounds < 1 || rounds > 20) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Value**\n> Usage: `ppanicconfig rounds <1-20>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildConfig.rounds = rounds;
      config[message.guild.id] = guildConfig;
      writeJSON('./data/ppanic_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Rounds Updated**\n> Set to ${rounds} rounds`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'addquestion' || subcommand === 'addq') {
      const question = args[1];
      const options = args.slice(2, 6);
      const correct = parseInt(args[6]);
      if (!question || options.length !== 4 || isNaN(correct) || correct < 0 || correct > 3) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Usage**\n> Usage: `ppanicconfig addquestion <question> <opt1> <opt2> <opt3> <opt4> <correct_index>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildConfig.questions.push({ q: question, options, correct });
      config[message.guild.id] = guildConfig;
      writeJSON('./data/ppanic_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Question Added**\n> Total custom questions: ${guildConfig.questions.length}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'removequestion' || subcommand === 'rmq') {
      const index = parseInt(args[1]) - 1;
      if (isNaN(index) || index < 0 || index >= guildConfig.questions.length) {
        const embed = new EmbedBuilder()
          .setDescription('> ✗ **Invalid Index**\n> Usage: `ppanicconfig removequestion <number>`')
          .setColor(ERROR_COLOR);
        return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
      }
      guildConfig.questions.splice(index, 1);
      config[message.guild.id] = guildConfig;
      writeJSON('./data/ppanic_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription(`> ✓ **Question Removed**\n> Total custom questions: ${guildConfig.questions.length}`)
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    if (subcommand === 'reset') {
      delete config[message.guild.id];
      writeJSON('./data/ppanic_config.json', config);
      const embed = new EmbedBuilder()
        .setDescription('> ✓ **Configuration Reset**\n> All settings restored to defaults.')
        .setColor(BLURPLE);
      return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setDescription('> **Subcommands:** show, lobbytime, questiontime, rounds, addquestion, removequestion, reset')
      .setColor(BLURPLE);
    return message.reply({ embeds: [brandEmbed(embed, client)] }).catch(() => {});
  }
};