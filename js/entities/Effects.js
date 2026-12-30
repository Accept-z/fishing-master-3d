import { STAGE } from '../../shared/constants.js';

// 预烘焙 3D 立体金币贴图（消除每帧上百次 createRadialGradient + fillText 开销！）
let BAKED_COIN_SPRITE = null;
function getCoinSprite() {
  if (BAKED_COIN_SPRITE) return BAKED_COIN_SPRITE;
  const size = 34;
  const h = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const g = ctx.createRadialGradient(h - 3, h - 3, 1, h, h, 14);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, '#fde047');
  g.addColorStop(0.75, '#f59e0b');
  g.addColorStop(1, '#92400e');

  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(h, h, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#fef9c3';
  ctx.stroke();

  ctx.fillStyle = '#78350f';
  ctx.font = '900 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('¥', h, h + 0.5);

  BAKED_COIN_SPRITE = c;
  return c;
}

export class EffectsManager {
  constructor() {
    this.flyingCoins = [];
    this.fountainCoins = [];
    this.floatingTexts = [];
    this.sparks = [];
    this.lightningBolts = [];
    this.shockwaves = [];
    this.waterRipples = [];

    this.shakeTimer = 0;
    this.shakeDuration = 0.01;
    this.shakeIntensity = 0;

    this.screenFlash = null;
    this.time = 0;
    this.vaultTarget = { x: 300, y: 836 };
    this.coinSprite = getCoinSprite();
  }

  setVaultTarget(x, y) {
    this.vaultTarget.x = x;
    this.vaultTarget.y = y;
  }

  triggerShake(intensity = 8, duration = 0.28) {
    // 柔和且干脆的震屏上限，避免剧烈抖动导致视觉发晕和重绘压力
    this.shakeIntensity = Math.min(14, Math.max(this.shakeIntensity, intensity));
    this.shakeDuration = Math.max(0.05, Math.min(0.45, duration));
    this.shakeTimer = Math.min(0.45, Math.max(this.shakeTimer, duration));
  }

  triggerScreenFlash(color = 'rgba(255, 240, 180, 1)', alpha = 0.32, duration = 0.2) {
    this.screenFlash = { color, maxAlpha: Math.min(0.38, alpha), timer: duration, duration };
  }

  getShakeOffset() {
    if (this.shakeTimer <= 0) return { x: 0, y: 0 };
    const damping = this.shakeTimer / this.shakeDuration;
    const mag = this.shakeIntensity * damping * damping;
    // 使用平滑正弦高频衰减震动（比每帧随机跳变更顺眼且无撕裂感）
    return {
      x: Math.sin(this.time * 68) * mag,
      y: Math.cos(this.time * 82) * mag * 0.75
    };
  }

  spawnWaterRipple(x, y, maxRadius = 72, color = 'rgba(125, 211, 252, 0.65)') {
    if (this.waterRipples.length >= 16) this.waterRipples.shift();
    this.waterRipples.push({ x, y, maxRadius, color, timer: 0, duration: 0.34 });
  }

  spawnCoinFountain(x, y, count = 24) {
    const budget = Math.max(0, 48 - this.fountainCoins.length);
    const n = Math.min(budget, Math.min(34, Math.max(8, count)));
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.1;
      const spd = 280 + Math.random() * 410;
      this.fountainCoins.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 85,
        spin: Math.random() * Math.PI * 2,
        scale: 0.85 + Math.random() * 0.35,
        timer: 0,
        duration: 0.95 + Math.random() * 0.35
      });
    }
  }

  /**
   * 财神降临「金币雨」随机事件专用轻量飘落金币（复用预烘焙贴图，零性能开销）
   */
  spawnRainCoin() {
    if (this.fountainCoins.length >= 44) return;
    this.fountainCoins.push({
      x: 80 + Math.random() * (STAGE.WIDTH - 160),
      y: -24,
      vx: (Math.random() - 0.5) * 45,
      vy: 140 + Math.random() * 110,
      spin: Math.random() * Math.PI * 2,
      scale: 0.78 + Math.random() * 0.28,
      timer: 0,
      duration: 1.9,
      isRain: true
    });
  }

  /**
   * 创建飘字时离线烘焙为一张小型 Canvas 位图：
   * 彻底消除战斗高潮时每帧执行 40+ 次极慢的中文字体 strokeText() 描边计算！
   */
  _bakeFloatingTextSprite(text, subText, color, size, isCrit) {
    const c = document.createElement('canvas');
    const padX = 24;
    const h = subText ? size * 2.5 + 16 : size * 1.6 + 14;
    const ctx = c.getContext('2d');
    ctx.font = `900 ${size}px "Microsoft YaHei", sans-serif`;
    const mainW = ctx.measureText(text).width;
    let subW = 0;
    if (subText) {
      ctx.font = `900 ${isCrit ? 16 : 12}px "Microsoft YaHei", sans-serif`;
      subW = ctx.measureText(subText).width;
    }
    const w = Math.ceil(Math.max(mainW, subW) + padX * 2);
    c.width = w;
    c.height = Math.ceil(h);

    const cx = w * 0.5;
    const mainY = subText ? c.height * 0.64 : c.height * 0.52;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `900 ${size}px "Microsoft YaHei", sans-serif`;
    ctx.lineWidth = isCrit ? 5.5 : 4;
    ctx.strokeStyle = isCrit ? '#7f1d1d' : 'rgba(2, 6, 23, 0.92)';
    ctx.strokeText(text, cx, mainY);
    ctx.fillStyle = isCrit ? '#fef08a' : color;
    ctx.fillText(text, cx, mainY);

    if (subText) {
      ctx.font = `900 ${isCrit ? 16 : 12}px "Microsoft YaHei", sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      const subY = mainY - size * 0.82;
      ctx.strokeText(subText, cx, subY);
      ctx.fillStyle = isCrit ? '#fb7185' : '#67e8f9';
      ctx.fillText(subText, cx, subY);
    }
    return c;
  }

  spawnFloatingText(x, y, text, { color = '#fde047', size = 24, subText = '', isCrit = false } = {}) {
    if (this.floatingTexts.length >= 22) this.floatingTexts.shift();
    const sprite = this._bakeFloatingTextSprite(text, subText, color, size, isCrit);
    this.floatingTexts.push({
      x,
      y,
      sprite,
      isCrit,
      timer: 0,
      duration: isCrit ? 1.25 : 0.95
    });
  }

  spawnHitSparks(x, y, color = '#38bdf8', count = 8) {
    const budget = Math.max(0, 85 - this.sparks.length);
    const n = Math.min(budget, count);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 195;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.2 + Math.random() * 3.2,
        color,
        timer: 0,
        duration: 0.28 + Math.random() * 0.22
      });
    }
  }

  spawnLightningBolt(x1, y1, x2, y2) {
    if (this.lightningBolts.length >= 12) this.lightningBolts.shift();
    const segments = 7;
    const pts = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jitter = (Math.random() - 0.5) * 42;
      pts.push({ x: x1 + dx * t + nx * jitter, y: y1 + dy * t + ny * jitter });
    }
    pts.push({ x: x2, y: y2 });
    this.lightningBolts.push({ pts, timer: 0, duration: 0.45 });
  }

  spawnExplosion(x, y, maxRadius = 300, color = '#fb923c') {
    if (this.shockwaves.length >= 8) this.shockwaves.shift();
    this.shockwaves.push({ x, y, maxRadius, color, timer: 0, duration: 0.55 });
    this.spawnHitSparks(x, y, '#fde047', 22);
    this.spawnHitSparks(x, y, '#f43f5e', 16);
  }

  update(dt) {
    this.time += dt;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    if (this.screenFlash) {
      this.screenFlash.timer -= dt;
      if (this.screenFlash.timer <= 0) this.screenFlash = null;
    }

    for (let i = this.waterRipples.length - 1; i >= 0; i--) {
      this.waterRipples[i].timer += dt;
      if (this.waterRipples[i].timer >= this.waterRipples[i].duration) this.waterRipples.splice(i, 1);
    }

    for (let i = this.fountainCoins.length - 1; i >= 0; i--) {
      const fc = this.fountainCoins[i];
      fc.timer += dt;
      fc.spin += dt * (fc.isRain ? 10 : 18);
      if (!fc.isRain) fc.vy += 880 * dt;
      else fc.vy += 90 * dt;
      fc.x += fc.vx * dt;
      fc.y += fc.vy * dt;
      if (fc.timer >= fc.duration || fc.y > STAGE.HEIGHT + 40) this.fountainCoins.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.timer += dt;
      ft.y -= (ft.isCrit ? 48 : 38) * dt;
      if (ft.timer >= ft.duration) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.timer += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.92;
      s.vy *= 0.92;
      if (s.timer >= s.duration) this.sparks.splice(i, 1);
    }

    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].timer += dt;
      if (this.lightningBolts[i].timer >= this.lightningBolts[i].duration) this.lightningBolts.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].timer += dt;
      if (this.shockwaves[i].timer >= this.shockwaves[i].duration) this.shockwaves.splice(i, 1);
    }
  }

  /**
   * 轻量级燃血边缘边框气场（纯描边零全屏径向渐变，保证满帧 60FPS）
   */
  renderCombatAura(ctx, { feverActive = false, frenzyActive = false, bossActive = false } = {}) {
    if (!feverActive && !frenzyActive && !bossActive) return;
    const pulse = 0.55 + 0.45 * Math.sin(this.time * 8);
    ctx.save();
    ctx.lineWidth = 12;
    ctx.strokeStyle = frenzyActive
      ? `rgba(249, 115, 22, ${0.42 * pulse})`
      : bossActive
        ? `rgba(239, 68, 68, ${0.38 * pulse})`
        : `rgba(250, 204, 21, ${0.32 * pulse})`;
    ctx.strokeRect(6, 6, STAGE.WIDTH - 12, STAGE.HEIGHT - 12);
    ctx.restore();
  }

  render(ctx) {
    // 1. 水波冲击涟漪
    for (const wr of this.waterRipples) {
      const t = wr.timer / wr.duration;
      const r = 10 + wr.maxRadius * (1 - (1 - t) * (1 - t));
      ctx.globalAlpha = (1 - t) * 0.72;
      ctx.strokeStyle = wr.color;
      ctx.lineWidth = 2.8 * (1 - t);
      ctx.beginPath();
      ctx.arc(wr.x, wr.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 2. 核爆 / 深海漩涡冲击波（轻量双圈无渐变创建）
    for (const sw of this.shockwaves) {
      const t = sw.timer / sw.duration;
      const r = sw.maxRadius * (1 - Math.pow(1 - t, 3));
      const alpha = (1 - t) * 0.9;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sw.color === '#c084fc' ? 'rgba(168, 85, 247, 0.24)' : 'rgba(251, 146, 60, 0.22)';
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = sw.color === '#c084fc' ? '#e879f9' : '#fde047';
      ctx.lineWidth = 7 * (1 - t);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 3. 高压闪电链电弧
    if (this.lightningBolts.length > 0) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const bolt of this.lightningBolts) {
        const alpha = 1 - bolt.timer / bolt.duration;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 8;
        ctx.beginPath();
        bolt.pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. 爆裂火花粒子（极速 fillRect 批处理）
    for (const s of this.sparks) {
      ctx.globalAlpha = 1 - s.timer / s.duration;
      ctx.fillStyle = s.color;
      const d = s.r * 1.8;
      ctx.fillRect(s.x - s.r, s.y - s.r, d, d);
    }
    ctx.globalAlpha = 1;

    // 5. 极速预烘焙 3D 旋转金币贴图绘制（零渐变、零描边文字开销！）
    const sprite = this.coinSprite;
    const sw = sprite.width;
    const sh = sprite.height;
    for (const fc of this.fountainCoins) {
      const alpha = fc.timer > fc.duration * 0.72 ? 1 - (fc.timer - fc.duration * 0.72) / (fc.duration * 0.28) : 1;
      const sx = Math.max(0.24, Math.abs(Math.cos(fc.spin))) * fc.scale;
      const dw = sw * sx;
      const dh = sh * fc.scale;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.drawImage(sprite, fc.x - dw * 0.5, fc.y - dh * 0.5, dw, dh);
    }
    ctx.globalAlpha = 1;
    for (const c of this.flyingCoins) {
      if (c.timer < 0) continue;
      const sx = Math.max(0.24, Math.abs(Math.cos(c.spinPhase)));
      const dw = sw * sx;
      ctx.drawImage(sprite, c.x - dw * 0.5, c.y - sh * 0.5, dw, sh);
    }

    // 6. 极速预烘焙飘字位图绘制（零每帧 strokeText 开销！）
    for (const ft of this.floatingTexts) {
      const t = ft.timer / ft.duration;
      const pop = ft.isCrit ? 1.28 : 1.14;
      const scale = t < 0.16 ? 0.55 + (t / 0.16) * pop : (0.55 + pop) - Math.min(0.4, (t - 0.16) * 0.7);
      const alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      const dw = ft.sprite.width * scale;
      const dh = ft.sprite.height * scale;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.drawImage(ft.sprite, ft.x - dw * 0.5, ft.y - dh * 0.5, dw, dh);
    }
    ctx.globalAlpha = 1;

    // 7. 轻量全屏闪白（不用昂贵 screen 混合模式）
    if (this.screenFlash) {
      const ratio = this.screenFlash.timer / this.screenFlash.duration;
      ctx.save();
      ctx.globalAlpha = this.screenFlash.maxAlpha * ratio;
      ctx.fillStyle = this.screenFlash.color;
      ctx.fillRect(0, 0, STAGE.WIDTH, STAGE.HEIGHT);
      ctx.restore();
    }
  }
}
