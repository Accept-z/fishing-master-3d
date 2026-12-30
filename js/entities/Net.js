// 预烘焙经典《千炮捕鱼 / 捕鱼达人》细密菱形编织丝网纹理，带边缘金珠铅坠与真实水花感
let WOVEN_NET_CACHE = new Map();

function getWovenNetTexture(color) {
  if (WOVEN_NET_CACHE.has(color)) return WOVEN_NET_CACHE.get(color);

  const size = 256;
  const half = size * 0.5;
  const r = half - 14;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.save();
  ctx.translate(half, half);

  // 1. 圆形裁剪内部编织细密菱形丝网
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();

  // 网面淡淡荧光水膜底色
  const bg = ctx.createRadialGradient(0, 0, 8, 0, 0, r);
  bg.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  bg.addColorStop(0.65, 'rgba(56, 189, 248, 0.14)');
  bg.addColorStop(1, 'rgba(255, 255, 255, 0.34)');
  ctx.fillStyle = bg;
  ctx.fillRect(-half, -half, size, size);

  // 致密交叉弧线编织绳网 (22度斜向菱形网格，还原真实撒网手感)
  const step = 18;
  ctx.lineWidth = 1.65;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  for (let i = -size; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, -half);
    ctx.quadraticCurveTo(i * 0.78, 0, i + size * 0.55, half);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, -half);
    ctx.quadraticCurveTo(i * 0.78, 0, i - size * 0.55, half);
    ctx.stroke();
  }

  // 叠一层档位彩色霓虹丝线辉光
  ctx.globalCompositeOperation = 'screen';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.65;
  for (let i = -size; i <= size; i += step * 2) {
    ctx.beginPath();
    ctx.moveTo(i, -half);
    ctx.lineTo(i + size * 0.55, half);
    ctx.moveTo(i, -half);
    ctx.lineTo(i - size * 0.55, half);
    ctx.stroke();
  }
  ctx.restore();

  // 2. 外圈加粗编织网纲与 16 颗立体金珠铅坠
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const beads = 16;
  for (let i = 0; i < beads; i++) {
    const ang = (i / beads) * Math.PI * 2;
    const bx = Math.cos(ang) * r;
    const by = Math.sin(ang) * r;
    const bg2 = ctx.createRadialGradient(bx - 1.5, by - 1.5, 0.5, bx, by, 5.2);
    bg2.addColorStop(0, '#ffffff');
    bg2.addColorStop(0.45, '#fde047');
    bg2.addColorStop(1, '#b45309');
    ctx.fillStyle = bg2;
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  WOVEN_NET_CACHE.set(color, c);
  return c;
}

export class Net {
  constructor({ x, y, radius, color, accent }) {
    this.x = x;
    this.y = y;
    this.maxRadius = radius;
    this.color = color;
    this.accent = accent || '#ffffff';
    this.timer = 0;
    this.duration = 0.36;
    this.alive = true;
    this.rotation = Math.random() * Math.PI * 2;
    this.tex = getWovenNetTexture(color);
  }

  update(dt) {
    this.timer += dt;
    if (this.timer >= this.duration) {
      this.alive = false;
    }
  }

  render(ctx) {
    const t = Math.min(1, this.timer / this.duration);
    // 撒网瞬间快速撑开并带轻微回弹，随后消散
    const popScale =
      t < 0.24
        ? 0.28 + (t / 0.24) * 0.84
        : 1.12 - ((t - 0.24) / 0.76) * 0.14;
    const r = this.maxRadius * popScale;
    const alpha = t < 0.45 ? 0.94 : (1 - (t - 0.45) / 0.55) * 0.94;

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation + t * 0.14);
    ctx.globalAlpha = Math.max(0, alpha);

    // 命中瞬间高能白光水花冲击
    if (t < 0.2) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const f = (1 - t / 0.2) * 0.85;
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 0.9);
      g.addColorStop(0, `rgba(255, 255, 255, ${f})`);
      g.addColorStop(0.5, this.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.drawImage(this.tex, -r, -r, r * 2, r * 2);
    ctx.restore();
  }
}
