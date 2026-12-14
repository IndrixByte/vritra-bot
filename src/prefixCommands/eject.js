const { AttachmentBuilder } = require('discord.js');
const axios = require('axios');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const sharp = require('sharp');
const { resolveMember, resolveUser } = require('../utils/resolve.js');
const { sendError } = require('../utils/ui.js');

function rng(seed) {
  let x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const SUIT_COLORS = ['#C51111', '#38FEDC', '#ED54BA', '#EF7D0D', '#F5F557'];

module.exports = {
  name: 'eject',
  aliases: ['impostor'],
  category: 'Fun',
  async execute(message, args, client) {
    try {
      let a = [...args];
      if (a[0] && (a[0].toLowerCase() === 'eject' || a[0].toLowerCase() === 'impostor')) a.shift();

      let forced = null;
      const last = a[a.length - 1]?.toLowerCase();
      if (last === 'impostor' || last === 'imp') { forced = true; a.pop(); }
      else if (last === 'crew' || last === 'not') { forced = false; a.pop(); }

      const isImpostor = forced !== null ? forced : (Math.random() < 0.4);

      let target = a.join(' ').trim();
      let user = null;
      let member = null;
      if (target) {
        member = await resolveMember(message.guild, target);
        user = member ? member.user : await resolveUser(client, message.guild, target);
      } else if (message.reference) {
        const ref = await message.channel.messages.fetch(message.reference.messageId).catch(() => null);
        if (ref) user = ref.author;
      }
      if (!user) user = message.author;
      if (!member && message.guild) member = await resolveMember(message.guild, user.id).catch(() => null);

      const name = (member?.displayName || user.displayName || user.username).normalize('NFKC');
      const avatarUrl = user.displayAvatarURL({ extension: 'png', size: 256 });
      const res = await axios.get(avatarUrl, { responseType: 'arraybuffer', timeout: 5000 });
      const avatar = await loadImage(Buffer.from(res.data));

      // suit color
      let suitColor = SUIT_COLORS[Math.floor(Math.random() * SUIT_COLORS.length)];
      if (member?.roles?.color?.hexColor) suitColor = member.roles.color.hexColor;

      const W = 560, H = 300, FRAMES = 40, HOLD = 10;
      const TOTAL = FRAMES + HOLD;

      // 60 stars, 3 layers
      const stars = Array.from({ length: 60 }, (_, i) => {
        const layer = i % 3;
        const speed = [0.3, 0.9, 1.8][layer];
        const size = [0.6, 1.2, 2.0][layer];
        const alpha = [0.3, 0.6, 0.9][layer];
        return {
          x: rng(i * 1.3) * W,
          y: rng(i * 2.7) * H,
          r: size + rng(i * 3.1) * 0.6,
          a: alpha,
          speed,
          phase: rng(i * 4.3) * Math.PI * 2,
        };
      });

      const line1 = isImpostor ? `${name} was The Impostor.` : `${name} was not The Impostor.`;
      const line2 = isImpostor ? '0 Impostors remain.' : '1 Impostor remains.';

      // font shrink
      let fontSize = 26;
      const tmpC = createCanvas(W, H);
      const tmpCtx = tmpC.getContext('2d');
      tmpCtx.font = `bold ${fontSize}px sans-serif`;
      while (tmpCtx.measureText(line1).width > W - 80 && fontSize > 14) {
        fontSize--;
        tmpCtx.font = `bold ${fontSize}px sans-serif`;
      }

      const frames = [];
      for (let f = 0; f < TOTAL; f++) {
        const canvas = createCanvas(W, H);
        const ctx = canvas.getContext('2d');

        // deep space gradient
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#05070E');
        grad.addColorStop(1, '#0B1021');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // stars
        for (const s of stars) {
          const tw = 0.7 + 0.3 * Math.sin((f * 0.15) + s.phase);
          ctx.globalAlpha = s.a * tw;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc((s.x - f * s.speed * 2 + W * 10) % W, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // crewmate animation frames 0-30
        const animFrame = Math.min(f, 30);
        const t = animFrame / 30;
        const cx = -90 + t * (650 + 90);
        const cy = H / 2 + Math.sin(t * Math.PI) * -40 + Math.sin(t * Math.PI * 2) * 15;
        const scale = 1.05 - t * (1.05 - 0.76);
        const rot = t * Math.PI * 2 * 1.35;

        if (f <= 30) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot);
          ctx.scale(scale, scale);

          // backpack
          ctx.fillStyle = suitColor;
          ctx.beginPath();
          ctx.roundRect(-38, -10, 18, 40, 8);
          ctx.fill();
          ctx.strokeStyle = '#0A0A0F';
          ctx.lineWidth = 2;
          ctx.stroke();

          // torso
          ctx.fillStyle = suitColor;
          ctx.beginPath();
          ctx.ellipse(0, 0, 26, 34, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0A0A0F';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          // shading
          const sh = ctx.createRadialGradient(-8, -12, 4, 0, 0, 34);
          sh.addColorStop(0, 'rgba(255,255,255,0.18)');
          sh.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = sh;
          ctx.beginPath();
          ctx.ellipse(0, 0, 26, 34, 0, 0, Math.PI * 2);
          ctx.fill();

          // legs
          ctx.fillStyle = suitColor;
          ctx.beginPath();
          ctx.roundRect(-18, 28, 14, 22, 6);
          ctx.fill();
          ctx.beginPath();
          ctx.roundRect(4, 28, 14, 22, 6);
          ctx.fill();
          ctx.strokeStyle = '#0A0A0F';
          ctx.lineWidth = 2;
          ctx.stroke();

          // visor
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(6, -6, 16, 11, -0.2, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(avatar, -10, -17, 32, 32);
          // shine
          const shine = ctx.createLinearGradient(-10, -17, 22, 15);
          shine.addColorStop(0, 'rgba(255,255,255,0.55)');
          shine.addColorStop(0.5, 'rgba(255,255,255,0.05)');
          shine.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = shine;
          ctx.fillRect(-10, -17, 32, 32);
          ctx.restore();
          ctx.strokeStyle = '#0A0A0F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(6, -6, 16, 11, -0.2, 0, Math.PI * 2);
          ctx.stroke();

          ctx.restore();
        }

        // vignette
        const vig = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 320);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, W, H);

        // text reveal frames 8-24
        if (f >= 8) {
          const progress = Math.min(1, (f - 8) / (24 - 8));
          const chars = Math.floor(line1.length * progress);
          const shown = line1.slice(0, chars);
          const typing = progress < 1;

          ctx.textAlign = 'center';
          ctx.font = `bold ${fontSize}px sans-serif`;
          ctx.shadowColor = '#000000';
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
          ctx.fillStyle = '#FFFFFF';
          let display = shown;
          if (typing && f % 6 < 3) display += '|';
          ctx.fillText(display, W / 2, 148);
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }

        // line2 fade frames 25-30
        if (f >= 25) {
          const fade = Math.min(1, (f - 25) / 5);
          ctx.globalAlpha = fade;
          ctx.font = '16px sans-serif';
          ctx.fillStyle = '#A1A1AA';
          ctx.textAlign = 'center';
          ctx.fillText(line2, W / 2, 180);
          ctx.globalAlpha = 1;
        }

        const imgData = ctx.getImageData(0, 0, W, H);
        frames.push(Buffer.from(imgData.data));
        f++;
      }

      const gifBuffer = await sharp(Buffer.concat(frames), { raw: { width: W, height: H * frames.length, channels: 4, pageHeight: H } })
        .gif({ delay: Array(frames.length).fill(45), loop: 0, effort: 1, colours: 128 })
        .toBuffer();

      await message.reply({ files: [new AttachmentBuilder(gifBuffer, { name: 'eject.gif' })], allowedMentions: { parse: [], repliedUser: false } });
    } catch (err) {
      console.error(err);
      await sendError(message, 'Eject Error', err?.message || 'Unknown error');
    }
  },
};
