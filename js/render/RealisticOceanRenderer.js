import { STAGE } from '../../shared/constants.js';

/**
 * 4 套 4K 电影级晴空 3D 实景海底皮肤（全部离线预烘焙为纯位图，彻底告别生硬矢量多边形，60 FPS 极致通透！）
 */
export const OCEAN_THEMES = {
  classic: {
    id: 'classic',
    name: '晴空亚特兰蒂斯',
    desc: '4K 明亮蔚蓝沉没圣殿 + 动态丁达尔阳光水柱与 3D 黄金罗盘法阵（推荐默认）',
    maps: ['bg_coral', 'bg_atlantis'],
    filter: 'saturate(1.26) contrast(1.07) brightness(1.24)',
    tintStops: [
      [0, 'rgba(125, 243, 255, 0.22)'],
      [0.55, 'rgba(14, 138, 212, 0.1)'],
      [1, 'rgba(3, 52, 108, 0.34)']
    ],
    accentPrimary: '#67e8f9',
    accentSecondary: '#fde047',
    rayTint: 'rgba(195, 248, 255, 0.24)',
    causticAlpha: 0.22
  },
  arcade: {
    id: 'arcade',
    name: '马尔代夫琉璃海',
    desc: '真实阳光热带白金沙涟与 4K 深海珊瑚礁实景摄影',
    maps: ['bg_sand_photo', 'bg_reef_photo'],
    filter: 'saturate(1.2) contrast(1.06) brightness(1.16)',
    multiplyTint: ['#0ea5e9', '#0369a1'],
    tintStops: [
      [0, 'rgba(165, 243, 252, 0.24)'],
      [0.58, 'rgba(14, 132, 206, 0.14)'],
      [1, 'rgba(3, 56, 114, 0.34)']
    ],
    accentPrimary: '#38bdf8',
    accentSecondary: '#fbbf24',
    rayTint: 'rgba(220, 252, 255, 0.26)',
    causticAlpha: 0.24
  },
  palace: {
    id: 'palace',
    name: '碧波翡翠龙宫',
    desc: '阳光翠绿热带碧海 + 温润鎏金海底天光与祥云法阵',
    maps: ['bg_lagoon_photo', 'bg_coral'],
    filter: 'saturate(1.18) contrast(1.06) brightness(1.14)',
    tintStops: [
      [0, 'rgba(110, 231, 183, 0.2)'],
      [0.58, 'rgba(13, 148, 136, 0.12)'],
      [1, 'rgba(6, 70, 90, 0.34)']
    ],
    accentPrimary: '#fde047',
    accentSecondary: '#5eead4',
    rayTint: 'rgba(254, 249, 195, 0.22)',
    causticAlpha: 0.22
  },
  cyber: {
    id: 'cyber',
    name: '星光珊瑚秘境',
    desc: '明艳 4K 珊瑚礁深海秘境 + 梦幻蓝紫流光法阵',
    maps: ['bg_reef_photo', 'bg_atlantis'],
    filter: 'saturate(1.32) contrast(1.08) brightness(1.3)',
    tintStops: [
      [0, 'rgba(147, 197, 253, 0.22)'],
      [0.58, 'rgba(37, 99, 235, 0.14)'],
      [1, 'rgba(15, 36, 98, 0.4)']
    ],
    accentPrimary: '#c084fc',
    accentSecondary: '#38bdf8',
    rayTint: 'rgba(216, 180, 254, 0.22)',
    causticAlpha: 0.22
  }
};

export class RealisticOceanRenderer {
  constructor(assets) {
    this.assets = assets;
    this.time = 0;
    this.themeId = 'classic';

    // 实时 3D 摄像机视差坐标（鼠标瞄准 + 柔和海浪呼吸）
    this.camX = 0;
    this.camY = 0;
    this.targetCamX = 0;
    this.targetCamY = 0;

    this.bakedCache = new Map();
    this.causticTile = this._createSparklingCausticTile(256);
    this.causticPattern = null;
    this.bubbleSprite = this._createPearlBubbleSprite(36);
    this.goldDustSprite = this._createGoldDustSprite(32);
    this.raySprite = this._createSunRaySprite();

    // 1. 深海底层游鱼剪影群（营造多层次 3D 水体景深，绝不抢前景主角鱼风头）
    this.deepShoal = Array.from({ length: 12 }, (_, i) => ({
      x: Math.random() * STAGE.WIDTH,
      y: 160 + Math.random() * (STAGE.HEIGHT - 320),
      speed: (20 + Math.random() * 24) * (i % 2 === 0 ? 1 : -1),
      size: 15 + Math.random() * 16,
      phase: Math.random() * Math.PI * 2
    }));

    // 2. 四角柔和摇曳的有机半透明海藻枝蔓（细腻自然融入海床，彻底淘汰生硬几何块！）
    this.organicKelp = [
      { x: 42, y: 880, h: 165, lean: 24, phase: 0.2, hue: 'rgba(16, 185, 129, 0.34)' },
      { x: 74, y: 895, h: 130, lean: 36, phase: 1.4, hue: 'rgba(45, 212, 191, 0.28)' },
      { x: 1558, y: 880, h: 168, lean: -26, phase: 2.3, hue: 'rgba(16, 185, 129, 0.34)' },
      { x: 1524, y: 895, h: 132, lean: -38, phase: 3.7, hue: 'rgba(45, 212, 191, 0.28)' },
      { x: 36, y: 12, h: -125, lean: 28, phase: 0.8, hue: 'rgba(56, 189, 248, 0.24)' },
      { x: 1564, y: 12, h: -125, lean: -28, phase: 4.1, hue: 'rgba(56, 189, 248, 0.24)' }
    ];

    // 3. 3D 景深悬浮星光金粉（营造富丽堂皇的海洋宝藏氛围）
    this.goldDust = Array.from({ length: 24 }, () => {
      const depth = 0.35 + Math.random() * 0.85;
      return {
        x: Math.random() * STAGE.WIDTH,
        y: Math.random() * STAGE.HEIGHT,
        depth,
        r: 2.2 + depth * 4.5,
        vx: (-6 + Math.random() * 12) * depth,
        vy: (-10 - Math.random() * 16) * depth,
        phase: Math.random() * Math.PI * 2
      };
    });

    // 4. 3D 分层上升水晶珍珠气泡
    this.bubbles = Array.from({ length: 24 }, () => {
      const depth = 0.4 + Math.random() * 0.9;
      return {
        x: Math.random() * STAGE.WIDTH,
        y: Math.random() * STAGE.HEIGHT,
        depth,
        r: (3.2 + Math.random() * 6) * depth,
        speed: (28 + Math.random() * 44) * depth,
        wobble: (8 + Math.random() * 14) * depth,
        phase: Math.random() * Math.PI * 2
      };
    });
  }

  setTheme(themeId) {
    if (OCEAN_THEMES[themeId]) {
      this.themeId = themeId;
    }
  }

  setParallaxAim(stageX, stageY) {
    this.targetCamX = Math.max(-1, Math.min(1, (stageX / STAGE.WIDTH - 0.5) * 2));
    this.targetCamY = Math.max(-1, Math.min(1, (stageY / STAGE.HEIGHT - 0.5) * 2));
  }

  _getBakedMap(mapIndex) {
    const idx = mapIndex === 1 ? 1 : 0;
    const cacheKey = `${this.themeId}_${idx}`;
    if (this.bakedCache.has(cacheKey)) return this.bakedCache.get(cacheKey);

    const theme = OCEAN_THEMES[this.themeId] || OCEAN_THEMES.classic;
    const mapKey = theme.maps[idx];
    const bgImg = this.assets.get(mapKey) || this.assets.get('bg_coral') || this.assets.get('bg_atlantis');
    if (!bgImg) return null;

    // 留出 36px 视差安全余边，支持 3D 镜头丝滑平移不露黑边
    const pad = 36;
    const cw = STAGE.WIDTH + pad * 2;
    const ch = STAGE.HEIGHT + pad * 2;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d', { alpha: false });

    const scale = Math.max(cw / bgImg.width, ch / bgImg.height);
    const dw = bgImg.width * scale;
    const dh = bgImg.height * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.5;

    ctx.save();
    ctx.filter = theme.filter || 'none';
    ctx.drawImage(bgImg, dx, dy, dw, dh);
    ctx.restore();

    if (mapKey === 'bg_sand_photo' && theme.multiplyTint) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const oceanG = ctx.createRadialGradient(cw * 0.5, ch * 0.44, 120, cw * 0.5, ch * 0.5, cw * 0.72);
      oceanG.addColorStop(0, '#7dd3fc');
      oceanG.addColorStop(0.5, theme.multiplyTint[0]);
      oceanG.addColorStop(1, theme.multiplyTint[1]);
      ctx.fillStyle = oceanG;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sunLift = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 40, cw * 0.5, ch * 0.45, cw * 0.58);
      sunLift.addColorStop(0, 'rgba(125, 243, 255, 0.34)');
      sunLift.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
      sunLift.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sunLift;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    }

    // 柔和通透的中心天光 + 四周蔚蓝景深晕影
    ctx.save();
    const vig = ctx.createRadialGradient(cw * 0.5, ch * 0.46, cw * 0.16, cw * 0.5, ch * 0.5, cw * 0.66);
    for (const [stop, color] of theme.tintStops) {
      vig.addColorStop(stop, color);
    }
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();

    this.bakedCache.set(cacheKey, c);
    return c;
  }

  _createPearlBubbleSprite(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const h = size * 0.5;
    const r = h - 2;
    const g = ctx.createRadialGradient(h - r * 0.35, h - r * 0.35, r * 0.08, h, h, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    g.addColorStop(0.35, 'rgba(224, 248, 255, 0.3)');
    g.addColorStop(0.85, 'rgba(125, 211, 252, 0.25)');
    g.addColorStop(1, 'rgba(186, 230, 253, 0.72)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h, h, r, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  _createGoldDustSprite(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const h = size * 0.5;
    const g = ctx.createRadialGradient(h, h, 0.5, h, h, h);
    g.addColorStop(0, 'rgba(255, 253, 230, 0.95)');
    g.addColorStop(0.35, 'rgba(253, 224, 71, 0.45)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h, h, h, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  _createSunRaySprite() {
    const c = document.createElement('canvas');
    c.width = 280;
    c.height = 920;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 920);
    g.addColorStop(0, 'rgba(210, 252, 255, 0.28)');
    g.addColorStop(0.42, 'rgba(125, 232, 255, 0.11)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(95, 0);
    ctx.lineTo(185, 0);
    ctx.lineTo(280, 920);
    ctx.lineTo(0, 920);
    ctx.closePath();
    ctx.fill();
    return c;
  }

  _createSparklingCausticTile(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const imgData = ctx.createImageData(size, size);

    const pts = Array.from({ length: 15 }, () => ({
      x: Math.random() * size,
      y: Math.random() * size
    }));

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let d1 = 9999;
        let d2 = 9999;
        for (const p of pts) {
          let dx = Math.abs(x - p.x);
          let dy = Math.abs(y - p.y);
          if (dx > size * 0.5) dx = size - dx;
          if (dy > size * 0.5) dy = size - dy;
          const d = Math.hypot(dx, dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
        const ridge = Math.max(0, 1 - (d2 - d1) / 13.5);
        const val = Math.pow(ridge, 2.5);
        const idx = (y * size + x) * 4;
        imgData.data[idx] = Math.round(195 * val);
        imgData.data[idx + 1] = Math.round(248 * val);
        imgData.data[idx + 2] = Math.round(255 * val);
        imgData.data[idx + 3] = Math.round(115 * val);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return c;
  }

  update(dt) {
    this.time += dt;

    const breathX = Math.sin(this.time * 0.42) * 0.14;
    const breathY = Math.cos(this.time * 0.34) * 0.1;
    this.camX += (this.targetCamX * 0.65 + breathX - this.camX) * Math.min(1, dt * 3.6);
    this.camY += (this.targetCamY * 0.65 + breathY - this.camY) * Math.min(1, dt * 3.6);

    for (const f of this.deepShoal) {
      f.x += f.speed * dt;
      if (f.x > STAGE.WIDTH + 80) f.x = -80;
      if (f.x < -80) f.x = STAGE.WIDTH + 80;
    }

    for (const s of this.goldDust) {
      s.x = (s.x + s.vx * dt + STAGE.WIDTH) % STAGE.WIDTH;
      s.y = (s.y + s.vy * dt + STAGE.HEIGHT) % STAGE.HEIGHT;
    }

    for (const b of this.bubbles) {
      b.y -= b.speed * dt;
      if (b.y < -25) {
        b.y = STAGE.HEIGHT + 25;
        b.x = Math.random() * STAGE.WIDTH;
      }
    }
  }

  renderSeabed(ctx, mapIndex = 0, tideWipe = null, combatState = {}) {
    const theme = OCEAN_THEMES[this.themeId] || OCEAN_THEMES.classic;
    const bgShiftX = -36 - this.camX * 20;
    const bgShiftY = -36 - this.camY * 13;

    // 1. 4K 清透实景海床（随 3D 视差丝滑移动）
    const baked = this._getBakedMap(mapIndex);
    if (baked) {
      ctx.drawImage(baked, bgShiftX, bgShiftY);
    } else {
      ctx.fillStyle = '#0668a8';
      ctx.fillRect(0, 0, STAGE.WIDTH, STAGE.HEIGHT);
    }

    if (tideWipe) {
      const nextBaked = this._getBakedMap(tideWipe.nextMapIndex);
      const sweepX = STAGE.WIDTH * (1 - tideWipe.progress);
      if (nextBaked) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(sweepX, 0, STAGE.WIDTH - sweepX, STAGE.HEIGHT);
        ctx.clip();
        ctx.drawImage(nextBaked, bgShiftX, bgShiftY);
        ctx.restore();
      }
    }

    // 2. 中央 3D 倾斜黄金罗盘光环（细腻精致、BOSS/奇遇时燃烧流金加速！）
    this._render3DMagicFloorArray(ctx, theme, combatState);

    // 3. 深海远景游鱼剪影群（柔和多层水下纵深）
    this._renderDeepShoalSilhouettes(ctx);

    // 4. 钻石般闪耀的双层水波折射焦散
    if (!this.causticPattern) {
      this.causticPattern = ctx.createPattern(this.causticTile, 'repeat');
    }
    if (this.causticPattern) {
      const ox = (this.time * 22 - this.camX * 16) % 256;
      const oy = (this.time * 13 - this.camY * 11) % 256;
      ctx.save();
      ctx.globalAlpha = theme.causticAlpha;
      ctx.scale(1.6, 1.6);
      ctx.translate(ox, oy);
      ctx.fillStyle = this.causticPattern;
      ctx.fillRect(-ox - 256, -oy - 256, STAGE.WIDTH / 1.6 + 512, STAGE.HEIGHT / 1.6 + 512);
      ctx.restore();
    }

    // 5. 四角柔和摇曳的有机水草（自然优雅，零生硬多边形块！）
    this._renderOrganicKelp(ctx);
  }

  _render3DMagicFloorArray(ctx, theme, { bossActive = false, eventActive = false, feverActive = false } = {}) {
    const cx = STAGE.WIDTH * 0.5 - this.camX * 22;
    const cy = STAGE.HEIGHT * 0.5 - this.camY * 14;
    const speedMult = bossActive ? 2.5 : eventActive || feverActive ? 1.8 : 1.0;
    const ringColor = bossActive ? '#fb923c' : eventActive ? '#f0abfc' : theme.accentPrimary;
    const ringGold = '#fde047';
    const pulse = 0.72 + 0.28 * Math.sin(this.time * (bossActive ? 5.5 : 2.2));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(0.96, 0.88);
    ctx.globalCompositeOperation = 'screen';

    // 外环星轨
    ctx.save();
    ctx.rotate(this.time * 0.2 * speedMult);
    ctx.strokeStyle = ringColor;
    ctx.globalAlpha = (bossActive ? 0.45 : 0.24) * pulse;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([24, 14, 6, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, 212, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.fillStyle = ringGold;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 212, Math.sin(a) * 212, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 内环反旋细金环
    ctx.save();
    ctx.rotate(-this.time * 0.3 * speedMult);
    ctx.strokeStyle = ringGold;
    ctx.globalAlpha = (bossActive ? 0.38 : 0.18) * pulse;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 158, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Z 轴缓慢上浮扩张 3D 能量涟漪
    const floatPhase = (this.time * 0.32 * speedMult) % 1;
    const floatR = 130 + floatPhase * 92;
    ctx.strokeStyle = bossActive ? '#fde047' : ringColor;
    ctx.globalAlpha = Math.sin(floatPhase * Math.PI) * (bossActive ? 0.36 : 0.18);
    ctx.lineWidth = 2 * (1 - floatPhase * 0.45);
    ctx.beginPath();
    ctx.arc(this.camX * floatPhase * 16, this.camY * floatPhase * 12, floatR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  _renderDeepShoalSilhouettes(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 42, 86, 0.24)';
    for (const f of this.deepShoal) {
      const sx = f.x - this.camX * 14;
      const sy = f.y + Math.sin(this.time * 1.4 + f.phase) * 7 - this.camY * 9;
      const dir = f.speed >= 0 ? 1 : -1;
      const tailWag = Math.sin(this.time * 6 + f.phase) * 3;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(dir, 1);
      ctx.beginPath();
      ctx.ellipse(0, 0, f.size, f.size * 0.35, 0, 0, Math.PI * 2);
      ctx.moveTo(-f.size * 0.78, 0);
      ctx.lineTo(-f.size * 1.42, -f.size * 0.4 + tailWag);
      ctx.lineTo(-f.size * 1.42, f.size * 0.4 + tailWag);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _renderOrganicKelp(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const k of this.organicKelp) {
      const bx = k.x - this.camX * 12;
      const by = k.y - this.camY * 8;
      const sway = Math.sin(this.time * 1.5 + k.phase) * 22;
      const tx = bx + k.lean + sway;
      const ty = by - k.h;

      ctx.strokeStyle = k.hue;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + k.lean * 0.45 + sway * 0.45, by - k.h * 0.55, tx, ty);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(186, 252, 240, 0.28)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  renderWaterSurfaceOverlay(ctx, freezeTimer = 0, tideWipe = null) {
    // 1. 单通道合成：摇曳的 3D 体积丁达尔阳光束 + 闪耀海洋星光金粉（极速 60 FPS）
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rays = [
      { baseX: 240, phase: 0.2, scale: 1.15, alpha: 0.34 },
      { baseX: 680, phase: 1.6, scale: 1.35, alpha: 0.4 },
      { baseX: 1140, phase: 3.1, scale: 1.2, alpha: 0.34 }
    ];
    for (const r of rays) {
      const sway = Math.sin(this.time * 0.5 + r.phase) * 44;
      const rx = r.baseX + sway + this.camX * 42;
      ctx.globalAlpha = r.alpha * (0.8 + 0.2 * Math.sin(this.time * 0.9 + r.phase));
      ctx.drawImage(this.raySprite, rx - 140 * r.scale, -30, 280 * r.scale, STAGE.HEIGHT + 60);
    }

    for (const s of this.goldDust) {
      const sx = s.x + this.camX * 48 * s.depth;
      const sy = s.y + this.camY * 32 * s.depth;
      const alpha = (0.34 + 0.42 * Math.sin(this.time * 2.6 + s.phase)) * Math.min(1, s.depth);
      ctx.globalAlpha = alpha;
      const d = s.r * 2.8;
      ctx.drawImage(this.goldDustSprite, sx - d * 0.5, sy - d * 0.5, d, d);
    }
    ctx.restore();

    // 2. 分层上升水晶珍珠气泡
    ctx.save();
    for (const b of this.bubbles) {
      const bx = b.x + Math.sin(this.time * 1.9 + b.phase) * b.wobble + this.camX * 34 * b.depth;
      const by = b.y + this.camY * 22 * b.depth;
      const d = b.r * 2;
      ctx.globalAlpha = 0.5 + b.depth * 0.45;
      ctx.drawImage(this.bubbleSprite, bx - b.r, by - b.r, d, d);
    }
    ctx.restore();

    if (tideWipe) {
      const sweepX = STAGE.WIDTH * (1 - tideWipe.progress);
      ctx.save();
      const waveGrad = ctx.createLinearGradient(sweepX - 110, 0, sweepX + 190, 0);
      waveGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      waveGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.94)');
      waveGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.62)');
      waveGrad.addColorStop(1, 'rgba(2, 132, 199, 0)');
      ctx.fillStyle = waveGrad;
      ctx.fillRect(sweepX - 110, 0, 300, STAGE.HEIGHT);
      ctx.restore();
    }

    if (freezeTimer > 0) {
      const alpha = Math.min(1, freezeTimer / 0.8);
      ctx.save();
      ctx.fillStyle = `rgba(125, 211, 252, ${0.22 * alpha})`;
      ctx.fillRect(0, 0, STAGE.WIDTH, STAGE.HEIGHT);
      ctx.strokeStyle = `rgba(224, 242, 254, ${0.72 * alpha})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, STAGE.WIDTH - 14, STAGE.HEIGHT - 14);
      ctx.restore();
    }
  }
}
