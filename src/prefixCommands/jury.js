const { COLORS, sendError, sendUsage, brandEmbed } = require('../utils/ui.js');
const {
  getJuryConfig,
  getActiveTrial,
  getTrial,
  createTrial,
  setTrialMessage,
  endTrial,
  concludeTrial,
  formatDuration,
  DEFAULT_DURATION
} = require('../utils/jury.js');
const { resolveMember } = require('../utils/resolve.js');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
  name: 'jury',
  aliases: ['trial'],
  description: 'Start a jury trial for a user',
  async execute(message, args, client) {
    const member = await resolveMember(message.guild, args[0]);
    if (!member) {
      return sendUsage(message, 'jury <user> [reason]', 'jury @user spamming');
    }

    if (member.id === message.author.id) {
      return sendError(message, 'Invalid Target', 'You cannot start a trial against yourself.');
    }

    if (member.user.bot) {
      return sendError(message, 'Invalid Target', 'You cannot start a trial against a bot.');
    }

    let reason = '';
    if (args.length > 1) {
      reason = args.slice(1).join(' ');
    }
    const guildId = message.guild.id;
    const config = getJuryConfig(guildId);

    if (config.enabled === false) {
      return sendError(message, 'Jury Disabled', 'The jury system is disabled in this server. Use `juryconfig enable` to enable it.');
    }

    const activeTrial = getActiveTrial(guildId);
    if (activeTrial) {
      return sendError(
        message,
        'Active Trial Exists',
        `There is already an active trial (ID: \`${activeTrial.trialId}\`). Wait for it to finish or use \`juryvotes\` to check.`
      );
    }

    const trial = createTrial(guildId, member.id, reason, message.author.id, DEFAULT_DURATION, message.channel.id);

    const voterRoleDisplay = config.voterRoleId ? `<@&${config.voterRoleId}>` : 'Everyone';
    const thresholdPct = (config.threshold * 100).toFixed(0);
    const footerText = `${thresholdPct}% guilty • Min ${config.minVotes} votes • ${formatDuration(config.timeoutMs)} timeout • ID: ${trial.trialId}`;

    let description = `> **∞ Jury Trial** — ${member}`;
    if (reason) {
      description += `\n> **Reason:** ${reason}`;
    }

    const embed = brandEmbed(new EmbedBuilder(), client)
      .setDescription(description)
      .setColor(COLORS.gold)
      .addFields(
        { name: 'By', value: message.author.toString(), inline: true },
        { name: 'Voters', value: voterRoleDisplay, inline: true },
        { name: 'Ends', value: `<t:${Math.floor(trial.expiresAt / 1000)}:R>`, inline: true }
      )
      .setFooter({ text: footerText })
      .setThumbnail(member.displayAvatarURL({ dynamic: true, size: 64 }));

    const row = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
          .setCustomId(`jury_guilty_${trial.trialId}`)
          .setLabel('∞ Guilty')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`jury_innocent_${trial.trialId}`)
          .setLabel('⊟ Innocent')
          .setStyle(ButtonStyle.Success)
      );

    const sentMessage = await message.reply({
      content: `${member}`,
      embeds: [brandEmbed(embed, client)],
      components: [row],
      allowedMentions: { users: [member.id], repliedUser: false }
    }).catch(() => null);

    if (!sentMessage) {
      endTrial(guildId, trial.trialId, 'failed');
      return sendError(message, 'Failed to Start Trial', 'Failed to send trial message.');
    }

    setTrialMessage(guildId, trial.trialId, message.channel.id, sentMessage.id);

    setTimeout(async () => {
      const trialData = getTrial(guildId, trial.trialId);
      if (trialData) {
        await concludeTrial(client, guildId, trialData);
      }
    }, DEFAULT_DURATION).unref();
  }
};