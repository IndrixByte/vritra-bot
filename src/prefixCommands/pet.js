const { AttachmentBuilder } = require('discord.js');
const axios = require('axios');
const { loadImage, createCanvas } = require('@napi-rs/canvas');
const sharp = require('sharp');
const { resolveMember, resolveUser } = require('../utils/resolve.js');
const { sendError } = require('../utils/ui.js');

module.exports = {
  name: 'pet',
  aliases: ['petpet', 'pat'],
  description: 'Pet an avatar',
  async execute(message, args, client) {
    let a = [...args];
    if (a[0] && ['pet', 'petpet', 'pat'].includes(a[0].toLowerCase())) a.shift();

    let delay = 35;
    const speed = a.find(x => ['fast', 'turbo', 'slow'].includes((x || '').toLowerCase()));
    if (speed && ['fast', 'turbo'].includes(speed.toLowerCase())) delay = 22;
    if (speed && speed.toLowerCase() === 'slow') delay = 55;

    try {
      let imageUrl = null;

      const att = message.attachments?.first?.();
      if (att && att.contentType && att.contentType.startsWith('image/')) {
        imageUrl = att.url;
      } else if (message.reference) {
        const replied = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
        if (replied) {
          const ratt = replied.attachments?.first?.();
          if (ratt && ratt.contentType && ratt.contentType.startsWith('image/')) imageUrl = ratt.url;
          else imageUrl = replied.author?.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });
        }
      }

      if (!imageUrl) {
        const q = a.filter(x => !['fast', 'turbo', 'slow'].includes((x || '').toLowerCase())).join(' ');
        if (q) {
          const member = await resolveMember(message.guild, q);
          if (member) imageUrl = member.user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });
          else {
            const user = await resolveUser(client, message.guild, q);
            if (user) imageUrl = user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });
          }
        }
      }

      if (!imageUrl) imageUrl = message.author.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });

      const res = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 5000 });
      const img = await loadImage(Buffer.from(res.data));

      const frames = [];
      for (let i = 0; i < 16; i++) {
        const canvas = createCanvas(160, 160);
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, 160, 160);

        const phase = (i / 16) * Math.PI * 2;
        const press = (1 - Math.cos(phase)) / 2;
        const scaleX = 1 + 0.24 * press;
        const scaleY = 1 - 0.26 * press;
        const wobble = Math.sin(phase) * 3;

        const size = 96;
        const cx = 80 + wobble;
        const cy = 148;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scaleX, scaleY);
        ctx.beginPath();
        ctx.arc(0, -size / 2, size / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, -size / 2, -size, size, size);
        ctx.restore();

        // hand
        const dx = Math.cos(phase) * 7;
        const dy = press * 20;
        const tilt = -0.14 + press * 0.22;

        ctx.save();
        ctx.translate(80 + dx, 28 + dy);
        ctx.rotate(tilt);

        ctx.fillStyle = '#FFE0BD';
        ctx.strokeStyle = '#2B1B12';
        ctx.lineWidth = 3.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // palm
        ctx.beginPath();
        ctx.ellipse(0, 0, 16, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // palm shadow
        ctx.fillStyle = '#F3C394';
        ctx.beginPath();
        ctx.ellipse(2, 4, 10, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFE0BD';
        // fingers
        for (let f = -2; f <= 2; f++) {
          ctx.beginPath();
          ctx.roundRect(-12 + f * 6, -22, 5, 16, 3);
          ctx.fill();
          ctx.stroke();
        }
        // thumb
        ctx.beginPath();
        ctx.roundRect(14, -6, 6, 14, 3);
        ctx.fill();
        ctx.stroke();

        ctx.restore();

        if (i >= 6 && i <= 10) {
          ctx.strokeStyle = '#2B1B12';
          ctx.lineWidth = 1.5;
          for (let k = 0; k < 3; k++) {
            ctx.beginPath();
            ctx.moveTo(95 + k * 4, 18 + k * 3);
            ctx.lineTo(105 + k * 4, 12 + k * 3);
            ctx.stroke();
          }
        }

        frames.push(canvas.toBuffer('raw'));
      }

      const gifBuffer = await sharp(Buffer.concat(frames), { raw: { width: 160, height: 160 * frames.length, channels: 4, pageHeight: 160 } })
        .gif({ delay: Array(frames.length).fill(delay), loop: 0, effort: 1, colours: 128 })
        .toBuffer();

      return message.reply({
        files: [new AttachmentBuilder(gifBuffer, { name: 'pet.gif' })],
        allowedMentions: { parse: [], repliedUser: false },
      });
    } catch (e) {
      return sendError(message, 'Pet', e?.message || 'Failed');
    }
  },
};
