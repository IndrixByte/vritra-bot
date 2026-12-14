const { createCanvas, loadImage } = require('@napi-rs/canvas');
const axios = require('axios');

const CARD_WIDTH = 934;
const CARD_HEIGHT = 282;

async function fetchAvatar(user, size = 256) {
  const url = user.displayAvatarURL({ extension: 'png', size, forceStatic: false });
  const response = await axios.get(url, { responseType: 'arraybuffer', timeout: 5000 });
  return loadImage(Buffer.from(response.data));
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function getLevel(xp) {
  return Math.floor(Math.sqrt(xp / 100));
}

function getXpForLevel(level) {
  return level * level * 100;
}

function getXpForNextLevel(level) {
  return (level + 1) * (level + 1) * 100;
}

function formatNumber(num) {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return String(num);
}

async function renderRankCard({ member, rank, total, level, xp, messages }) {
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext('2d');

  // Background
  const gradient = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  gradient.addColorStop(0, '#1E1F22');
  gradient.addColorStop(1, '#25262A');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle pattern
  ctx.fillStyle = 'rgba(255,255,255,0.02)';
  for (let i = 0; i < 50; i++) {
    const x = (i * 157) % CARD_WIDTH;
    const y = (i * 211) % CARD_HEIGHT;
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Accent bar at top
  const accentGradient = ctx.createLinearGradient(0, 0, CARD_WIDTH, 0);
  accentGradient.addColorStop(0, '#F472B6');
  accentGradient.addColorStop(0.5, '#9B87F5');
  accentGradient.addColorStop(1, '#38BDF8');
  ctx.fillStyle = accentGradient;
  ctx.fillRect(0, 0, CARD_WIDTH, 4);

  // Avatar
  const avatarSize = 180;
  const avatarX = 40;
  const avatarY = (CARD_HEIGHT - avatarSize) / 2;

  let avatarImg;
  try {
    avatarImg = await fetchAvatar(member.user);
  } catch {
    // fallback: draw placeholder
    ctx.fillStyle = '#2B2D31';
    drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 24);
    ctx.fill();
  }

  if (avatarImg) {
    ctx.save();
    drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 24);
    ctx.clip();
    ctx.drawImage(avatarImg, avatarX, avatarY, avatarSize, avatarSize);
    ctx.restore();
  }

  // Avatar border
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 24);
  ctx.stroke();

  // Content area
  const contentX = avatarX + avatarSize + 32;
  const contentY = avatarY;
  const contentWidth = CARD_WIDTH - contentX - 40;

  // Name & discriminator
  const displayName = member.displayName || member.user.globalName || member.user.username;
  const username = member.user.username;
  const discriminator = member.user.discriminator && member.user.discriminator !== '0' ? `#${member.user.discriminator}` : '';

  ctx.font = 'bold 28px sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(displayName, contentX, contentY + 36);

  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#9A9BA0';
  ctx.fillText(`@${username}${discriminator}`, contentX, contentY + 62);

  // Rank badge
  const rankText = `#${rank} / ${total}`;
  ctx.font = 'bold 16px sans-serif';
  const rankWidth = ctx.measureText(rankText).width + 24;
  const rankX = contentX + contentWidth - rankWidth;
  const rankY = contentY + 28;
  ctx.fillStyle = 'rgba(244,114,182,0.2)';
  drawRoundedRect(ctx, rankX, rankY, rankWidth, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#F472B6';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rankText, rankX + rankWidth / 2, rankY + 14);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Level & XP section
  const levelY = contentY + 98;
  const currentLevelXp = getXpForLevel(level);
  const nextLevelXp = getXpForNextLevel(level);
  const progressXp = xp - currentLevelXp;
  const neededXp = nextLevelXp - currentLevelXp;
  const progress = Math.max(0, Math.min(1, neededXp > 0 ? progressXp / neededXp : 1));

  // Level label
  ctx.font = 'bold 20px sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('LEVEL', contentX, levelY);
  ctx.font = 'bold 36px sans-serif';
  ctx.fillStyle = '#F472B6';
  ctx.fillText(String(level), contentX + 80, levelY);

  // XP bar
  const barX = contentX;
  const barY = levelY + 16;
  const barWidth = contentWidth;
  const barHeight = 14;

  // Bar background
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  drawRoundedRect(ctx, barX, barY, barWidth, barHeight, 7);
  ctx.fill();

  // Bar progress
  if (progress > 0) {
    const progressGradient = ctx.createLinearGradient(barX, barY, barX + barWidth, barY);
    progressGradient.addColorStop(0, '#F472B6');
    progressGradient.addColorStop(1, '#9B87F5');
    ctx.fillStyle = progressGradient;
    drawRoundedRect(ctx, barX, barY, barWidth * progress, barHeight, 7);
    ctx.fill();
  }

  // XP text
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#9A9BA0';
  ctx.textAlign = 'right';
  ctx.fillText(`${formatNumber(xp)} / ${formatNumber(nextLevelXp)} XP`, contentX + contentWidth, barY + barHeight + 20);
  ctx.textAlign = 'left';

  // Stats row
  const statsY = barY + barHeight + 48;
  const statItems = [
    { label: 'MESSAGES', value: formatNumber(messages) },
    { label: 'RANK', value: `#${rank}` },
    { label: 'TOTAL', value: formatNumber(total) },
  ];

  const statWidth = (contentWidth - 32) / 3;
  statItems.forEach((stat, i) => {
    const x = contentX + i * (statWidth + 16);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#6E6F73';
    ctx.fillText(stat.label, x, statsY);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(stat.value, x, statsY + 24);
  });

  return canvas.toBuffer('image/png');
}

module.exports = { renderRankCard };