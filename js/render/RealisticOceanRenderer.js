import { STAGE } from '../../shared/constants.js';

/**
 * 4 套 4K 实景深海 + 实时 3D 视差空间主题配置（全部离线预烘焙纹理，锁死 60 FPS！）
 */
export const OCEAN_THEMES = {
  classic: {
    id: 'classic',
    name: '阳光琉璃海湾',
    desc: '明亮通透马尔代夫晴空海水 + 3D 阳光柱群与白金沙涟（默认）',
    maps: ['bg_sand_photo', 'bg_coral'],
    filter: 'saturate(1.22) contrast(1.06) brightness(1.18)',
    multiplyTint: ['#0ea5e9', '#0369a1'],
    tintStops: [
      [0, 'rgba(125, 243, 255, 0.22)'],
      [0.58, 'rgba(14, 138, 212, 0.14)'],
      [1, 'rgba(3, 56, 116, 0.36)']
    ],
    accentPrimary: '#67e8f9',
    accentSecondary: '#fde047',
    pillarColor: '#1274b8',
    pillarDark: 'rgba(7, 56, 108, 0.88)',
    pillarRim: '#7dd3fc',
    causticAlpha: 0.24
  },
  arcade: {
    id: 'arcade',
    name: '晴空亚特兰蒂斯',
    desc: '明亮湛蓝沉没古神殿 + 璀璨阳光水柱与 3D 旋转法阵',
    maps: ['bg_coral', 'bg_atlantis'],
    filter: 'saturate(1.28) contrast(1.08) brightness(1.28)',
    tintStops: [
      [0, 'rgba(94, 234, 212, 0.22)'],
      [0.58, 'rgba(12, 116, 188, 0.16)'],
      [1, 'rgba(4, 48, 104, 0.38)']
    ],
    accentPrimary: '#38bdf8',
    accentSecondary: '#fde047',
    pillarColor: '#1574b2',
    pillarDark: 'rgba(8, 52, 98, 0.86)',
    pillarRim: '#67e8f9',
    causticAlpha: 0.22
  },
  palace: {
    id: 'palace',
    name: '碧波翡翠龙宫',
    desc: '阳光翠绿热带碧海 + 温润鎏金 3D 玉柱与祥云法阵',
    maps: ['bg_lagoon_photo', 'bg_coral'],
    filter: 'saturate(1.18) contrast(1.06) brightness(1.14)',
    tintStops: [
      [0, 'rgba(110, 231, 183, 0.2)'],
      [0.58, 'rgba(13, 148, 136, 0.14)'],
      [1, 'rgba(6, 72, 92, 0.36)']
    ],
    accentPrimary: '#fde047',
    accentSecondary: '#5eead4',
    pillarColor: '#0f766e',
    pillarDark: 'rgba(8, 66, 78, 0.86)',
    pillarRim: '#fef08a',
    causticAlpha: 0.22
  },
  cyber: {
    id: 'cyber',
    name: '炫彩珊瑚秘境',
    desc: '明艳深海珊瑚礁摄影 + 蓝紫琉璃 3D 发光晶柱',
    maps: ['bg_reef_photo', 'bg_atlantis'],
    filter: 'saturate(1.32) contrast(1.08) brightness(1.32)',
    tintStops: [
      [0, 'rgba(125, 211, 252, 0.2)'],
      [0.58, 'rgba(29, 78, 216, 0.18)'],
      [1, 'rgba(15, 36, 98, 0.42)']
    ],
    accentPrimary: '#c084fc',
    accentSecondary: '#38bdf8',
    pillarColor: '#2c4aa8',
    pillarDark: 'rgba(22, 34, 92, 0.86)',
    pillarRim: '#e879f9',
    causticAlpha: 0.22
  }
};

export class RealisticOceanRenderer {
  constructor(assets) {
    this.assets = assets;
    this.time = 0;
    this.themeId = 'classic';

    // 实时 3D 摄像机视差坐标（跟随鼠标瞄准 + 柔和海底暗涌呼吸，营造真实 3D 裸眼景深！）
    this.camX = 0; // -1 .. +1
    this.camY = 0; // -1 .. +1
    this.targetCamX = 0;
    this.targetCamY = 0;

    this.bakedCache = new Map();
    this.causticTile = this._createSilkyCausticTile(256);
    this.causticPattern = null;
    this.bubbleSprite = this._createBubbleSprite(32);
    this.bokehSprite = this._createBokehSprite(48);
    this.raySprite = this._createSunRaySprite();

    // 1. 远景深渊游鱼剪影群（位于海床深处，营造多层立体海洋生态纵深）
    this.deepShoal = Array.from({ length: 14 }, (_, i) => ({
      x: Math.random() * STAGE.WIDTH,
      y: 150 + Math.random() * (STAGE.HEIGHT - 300),
      z: 0.12 + Math.random() * 0.2,
      speed: (22 + Math.random() * 28) * (i % 2 === 0 ? 1 : -1),
      size: 16 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2
    }));

    // 2. 四周真实 3D 透视挤压海底巨柱/晶簇礁塔（柱顶随视角外扩位移，呈现震撼裸眼 3D 立体高度！）
    this.pillars3D = [
      { x: 118, y: 175, r: 44, h: 175, type: 'pillar', phase: 0.4 },
      { x: 1482, y: 185, r: 46, h: 185, type: 'pillar', phase: 1.8 },
      { x: 96, y: 695, r: 48, h: 190, type: 'pillar', phase: 3.1 },
      { x: 1504, y: 700, r: 46, h: 185, type: 'pillar', phase: 4.5 },
      { x: 245, y: 92, r: 30, h: 120, type: 'crystal', phase: 0.9 },
      { x: 1355, y: 96, r: 30, h: 125, type: 'crystal', phase: 2.5 },
      { x: 132, y: 445, r: 34, h: 145, type: 'crystal', phase: 5.1 },
      { x: 1468, y: 445, r: 34, h: 145, type: 'crystal', phase: 3.7 }
    ];

    // 3. 3D 立体海草/水草束（在四周随洋流摇曳，底部固定、顶部带 3D 透视位移）
    this.kelpClusters = [
      { x: 75, y: 310, count: 4, len: 115, phase: 0.2 },
      { x: 1525, y: 320, count: 4, len: 120, phase: 1.6 },
      { x: 82, y: 565, count: 4, len: 110, phase: 2.9 },
      { x: 1520, y: 575, count: 4, len: 115, phase: 4.2 },
      { x: 460, y: 865, count: 3, len: 92, phase: 1.1 },
      { x: 1140, y: 865, count: 3, len: 92, phase: 3.5 }
    ];

    // 4. 3D 空间悬浮微尘与景深光斑（近镜头颗粒更大更亮、视差位移更大）
    this.spores3D = Array.from({ length: 22 }, () => {
      const depth = 0.25 + Math.random() * 0.95; // 0.25 远景 .. 1.2 近镜头前景
      return {
        x: Math.random() * STAGE.WIDTH,
        y: Math.random() * STAGE.HEIGHT,
        depth,
        r: 2 + depth * 5.5,
        vx: (-6 + Math.random() * 12) * depth,
        vy: (-12 - Math.random() * 20) * depth,
        phase: Math.random() * Math.PI * 2
      };
    });

    this.bubbles = Array.from({ length: 22 }, () => {
      const depth = 0.4 + Math.random() * 0.85;
      return {
        x: Math.random() * STAGE.WIDTH,
        y: Math.random() * STAGE.HEIGHT,
        depth,
        r: (3 + Math.random() * 5.5) * depth,
        speed: (28 + Math.random() * 42) * depth,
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

  /**
   * 接收瞄准坐标（1600x900 逻辑坐标），平滑驱动 3D 立体空间视差
   */
  setParallaxAim(stageX, stageY) {
    this.targetCamX = Math.max(-1, Math.min(1, (stageX / STAGE.WIDTH - 0.5) * 2));
    this.targetCamY = Math.max(-1, Math.min(1, (stageY / STAGE.HEIGHT - 0.5) * 2));
  }

  /**
   * 真正的 3D 透视投影函数：将海床点 (x, y) 按高度 heightZ 朝镜头方向透视挤压
   */
  _project3D(x, y, heightZ) {
    const cx = STAGE.WIDTH * 0.5 + this.camX * 260;
    const cy = STAGE.HEIGHT * 0.5 + this.camY * 180;
    const k = heightZ / 920; // 焦距系数
    return {
      x: x + (x - cx) * k,
      y: y + (y - cy) * k,
      scale: 1 + k
    };
  }

  _getBakedMap(mapIndex) {
    const idx = mapIndex === 1 ? 1 : 0;
    const cacheKey = `${this.themeId}_${idx}`;
    if (this.bakedCache.has(cacheKey)) return this.bakedCache.get(cacheKey);

    const theme = OCEAN_THEMES[this.themeId] || OCEAN_THEMES.classic;
    const mapKey = theme.maps[idx];
    const bgImg = this.assets.get(mapKey) || this.assets.get('bg_atlantis') || this.assets.get('bg_coral');
    if (!bgImg) return null;

    // 额外留出 40px 视差安全余边，防止 3D 摄像机轻微平移露黑边
    const pad = 40;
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

      // 阳光海面清新通透高光提亮层，呈现出马尔代夫晴空碧海的清爽明丽感！
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sunLift = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 40, cw * 0.5, ch * 0.45, cw * 0.58);
      sunLift.addColorStop(0, 'rgba(125, 243, 255, 0.32)');
      sunLift.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
      sunLift.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sunLift;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    }

    ctx.save();
    const vig = ctx.createRadialGradient(cw * 0.5, ch * 0.48, cw * 0.16, cw * 0.5, ch * 0.5, cw * 0.64);
    for (const [stop, color] of theme.tintStops) {
      vig.addColorStop(stop, color);
    }
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();

    this.bakedCache.set(cacheKey, c);
    return c;
  }

  _createBubbleSprite(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const h = size * 0.5;
    const r = h - 2;
    const g = ctx.createRadialGradient(h - r * 0.32, h - r * 0.32, r * 0.08, h, h, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
    g.addColorStop(0.45, 'rgba(186, 230, 253, 0.22)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0.48)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h, h, r, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  _createBokehSprite(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const h = size * 0.5;
    const g = ctx.createRadialGradient(h, h, 1, h, h, h);
    g.addColorStop(0, 'rgba(224, 248, 255, 0.88)');
    g.addColorStop(0.4, 'rgba(56, 189, 248, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h, h, h, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  _createSunRaySprite() {
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 900;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 900);
    g.addColorStop(0, 'rgba(165, 243, 252, 0.22)');
    g.addColorStop(0.45, 'rgba(56, 189, 248, 0.08)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(80, 0);
    ctx.lineTo(160, 0);
    ctx.lineTo(240, 900);
    ctx.lineTo(0, 900);
    ctx.closePath();
    ctx.fill();
    return c;
  }

  _createSilkyCausticTile(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const imgData = ctx.createImageData(size, size);

    const pts = Array.from({ length: 14 }, () => ({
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
        const ridge = Math.max(0, 1 - (d2 - d1) / 14);
        const val = Math.pow(ridge, 2.5);
        const idx = (y * size + x) * 4;
        imgData.data[idx] = Math.round(170 * val);
        imgData.data[idx + 1] = Math.round(240 * val);
        imgData.data[idx + 2] = Math.round(255 * val);
        imgData.data[idx + 3] = Math.round(98 * val);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return c;
  }

  update(dt) {
    this.time += dt;

    // 柔和 3D 摄像机阻尼平滑 + 缓慢海底暗涌呼吸（不动鼠标也有立体呼吸感！）
    const breathX = Math.sin(this.time * 0.45) * 0.16;
    const breathY = Math.cos(this.time * 0.35) * 0.12;
    this.camX += (this.targetCamX * 0.72 + breathX - this.camX) * Math.min(1, dt * 3.8);
    this.camY += (this.targetCamY * 0.72 + breathY - this.camY) * Math.min(1, dt * 3.8);

    for (const f of this.deepShoal) {
      f.x += f.speed * dt;
      if (f.x > STAGE.WIDTH + 80) f.x = -80;
      if (f.x < -80) f.x = STAGE.WIDTH + 80;
    }

    for (const s of this.spores3D) {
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
    const bgShiftX = -40 - this.camX * 22;
    const bgShiftY = -40 - this.camY * 14;

    // 1. 4K 底层实景海床（随 3D 视差微微平移）
    const baked = this._getBakedMap(mapIndex);
    if (baked) {
      ctx.drawImage(baked, bgShiftX, bgShiftY);
    } else {
      ctx.fillStyle = '#031d3b';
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

    // 2. 3D 立体海底旋转全息能量法阵（随 BOSS / 奇遇 / 狂热加速旋转并发光！）
    this._render3DMagicFloorArray(ctx, theme, combatState);

    // 3. 远景深渊海底游鱼剪影群（营造多层次 3D 深水生态）
    this._renderDeepShoalSilhouettes(ctx);

    // 4. 实时水波焦散（带微弱视差）
    if (!this.causticPattern) {
      this.causticPattern = ctx.createPattern(this.causticTile, 'repeat');
    }
    if (this.causticPattern) {
      const ox = (this.time * 22 - this.camX * 18) % 256;
      const oy = (this.time * 13 - this.camY * 12) % 256;
      ctx.save();
      ctx.globalAlpha = theme.causticAlpha;
      ctx.scale(1.65, 1.65);
      ctx.translate(ox, oy);
      ctx.fillStyle = this.causticPattern;
      ctx.fillRect(-ox - 256, -oy - 256, STAGE.WIDTH / 1.65 + 512, STAGE.HEIGHT / 1.65 + 512);
      ctx.restore();
    }

    // 5. 四周真实 3D 透视挤压海底巨柱 & 发光水晶塔 & 摇曳立体海草丛（柱顶真实外扩，立体感炸裂！）
    this._render3DPerimeterStructures(ctx, theme, combatState);
  }

  /**
   * 中央海底 3D 倾斜透视旋转符文法阵（真实 3D 空间光环，BOSS/狂热时变红金加速！）
   */
  _render3DMagicFloorArray(ctx, theme, { bossActive = false, eventActive = false, feverActive = false } = {}) {
    const cx = STAGE.WIDTH * 0.5 - this.camX * 26;
    const cy = STAGE.HEIGHT * 0.5 - this.camY * 16;
    const speedMult = bossActive ? 2.4 : eventActive || feverActive ? 1.8 : 1.0;
    const ringColor = bossActive ? '#f97316' : eventActive ? '#e879f9' : theme.accentPrimary;
    const ringGold = bossActive || feverActive ? '#fde047' : theme.accentSecondary;
    const pulse = 0.72 + 0.28 * Math.sin(this.time * (bossActive ? 5.5 : 2.2));

    ctx.save();
    ctx.translate(cx, cy);
    // 随 3D 视差动态微倾平面，呈现出真实 3D 空间倾斜感
    const tiltX = 0.96 - Math.abs(this.camX) * 0.04;
    const tiltY = 0.88 - Math.abs(this.camY) * 0.06;
    ctx.scale(tiltX, tiltY);
    ctx.globalCompositeOperation = 'screen';

    // 外层旋转能量符文环
    ctx.save();
    ctx.rotate(this.time * 0.22 * speedMult);
    ctx.strokeStyle = ringColor;
    ctx.globalAlpha = (bossActive ? 0.42 : 0.22) * pulse;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([28, 14, 8, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, 224, 0, Math.PI * 2);
    ctx.stroke();

    // 8 方位 3D 立体能量刻度节点
    ctx.setLineDash([]);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * 224;
      const py = Math.sin(a) * 224;
      ctx.fillStyle = ringGold;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 中层反向旋转六芒星/几何光轨
    ctx.save();
    ctx.rotate(-this.time * 0.34 * speedMult);
    ctx.strokeStyle = ringGold;
    ctx.globalAlpha = (bossActive ? 0.36 : 0.16) * pulse;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 166, 0, Math.PI * 2);
    ctx.stroke();

    // 内接八边形能量框
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = (i * Math.PI) / 4;
      const rx = Math.cos(a) * 166;
      const ry = Math.sin(a) * 166;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();
    ctx.restore();

    // 3D 上浮立体光环（z 轴向上飘浮透视扩张，打造强烈 3D 空间纵深！）
    const floatPhase = (this.time * 0.35 * speedMult) % 1;
    const floatR = 135 + floatPhase * 95;
    const floatAlpha = Math.sin(floatPhase * Math.PI) * (bossActive ? 0.36 : 0.16);
    ctx.strokeStyle = ringColor;
    ctx.globalAlpha = floatAlpha;
    ctx.lineWidth = 2.2 * (1 - floatPhase * 0.5);
    ctx.beginPath();
    ctx.arc(this.camX * floatPhase * 18, this.camY * floatPhase * 14, floatR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  _renderDeepShoalSilhouettes(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(2, 16, 36, 0.32)';
    for (const f of this.deepShoal) {
      const sx = f.x - this.camX * 14;
      const sy = f.y + Math.sin(this.time * 1.4 + f.phase) * 8 - this.camY * 10;
      const dir = f.speed >= 0 ? 1 : -1;
      const tailWag = Math.sin(this.time * 6 + f.phase) * 3.5;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(dir, 1);
      ctx.beginPath();
      ctx.ellipse(0, 0, f.size, f.size * 0.36, 0, 0, Math.PI * 2);
      ctx.moveTo(-f.size * 0.78, 0);
      ctx.lineTo(-f.size * 1.45, -f.size * 0.42 + tailWag);
      ctx.lineTo(-f.size * 1.45, f.size * 0.42 + tailWag);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * 真正的 3D 透视挤压海底石柱与发光水晶塔（柱底与柱顶按 3D 透视投影连接成真实 3D 立体几何体！）
   */
  _render3DPerimeterStructures(ctx, theme, { bossActive = false } = {}) {
    const glowAccent = bossActive ? '#fb923c' : theme.pillarRim;

    // A. 3D 立体摇曳碧绿海草丛（明亮清新热带海藻色调）
    for (const k of this.kelpClusters) {
      const bx = k.x - this.camX * 22;
      const by = k.y - this.camY * 14;
      for (let i = 0; i < k.count; i++) {
        const ang = (i / k.count) * Math.PI * 2 + k.phase;
        const ox = bx + Math.cos(ang) * 14;
        const oy = by + Math.sin(ang) * 14;
        const top = this._project3D(ox, oy, k.len);
        const swayX = Math.sin(this.time * 1.7 + k.phase + i * 0.9) * 16;
        const swayY = Math.cos(this.time * 1.3 + k.phase + i) * 10;

        ctx.save();
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.56)';
        ctx.lineWidth = 7 - i * 0.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo(
          (ox + top.x) * 0.5 + swayX * 0.5,
          (oy + top.y) * 0.5 + swayY * 0.5,
          top.x + swayX,
          top.y + swayY
        );
        ctx.stroke();

        ctx.strokeStyle = 'rgba(167, 243, 208, 0.52)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // B. 3D 立体透视神殿巨柱与海底能量晶塔
    for (const p of this.pillars3D) {
      const bx = p.x - this.camX * 22;
      const by = p.y - this.camY * 14;
      const top = this._project3D(bx, by, p.h);
      const topR = p.r * top.scale;
      const pulse = 0.65 + 0.35 * Math.sin(this.time * 2.6 + p.phase);

      // 柱体底部清爽蔚蓝阴影（拒绝厚重乌黑阴影）
      ctx.save();
      ctx.fillStyle = 'rgba(3, 38, 82, 0.34)';
      ctx.beginPath();
      ctx.ellipse(bx + 14, by + 18, p.r * 1.35, p.r * 1.22, 0, 0, Math.PI * 2);
      ctx.fill();

      // 柱身真实 3D 双面受光棱柱多边形（明亮清透海底礁柱，立体不暗沉！）
      const dx = top.x - bx;
      const dy = top.y - by;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;

      // 受光亮面
      ctx.fillStyle = theme.pillarColor;
      ctx.beginPath();
      ctx.moveTo(bx + nx * p.r, by + ny * p.r);
      ctx.lineTo(top.x + nx * topR, top.y + ny * topR);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(bx, by);
      ctx.closePath();
      ctx.fill();

      // 背光面（晴朗深蓝而非乌黑色）
      ctx.fillStyle = theme.pillarDark || 'rgba(7, 56, 108, 0.88)';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(top.x, top.y);
      ctx.lineTo(top.x - nx * topR, top.y - ny * topR);
      ctx.lineTo(bx - nx * p.r, by - ny * p.r);
      ctx.closePath();
      ctx.fill();

      // 柱身中央高光棱线
      ctx.strokeStyle = 'rgba(224, 248, 255, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();

      // 3D 柱顶立体冠面（明澈蓝金晶石感）
      if (p.type === 'pillar') {
        ctx.fillStyle = '#0e5b96';
        ctx.beginPath();
        ctx.arc(top.x, top.y, topR, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = glowAccent;
        ctx.globalAlpha = 0.82 * pulse;
        ctx.stroke();

        ctx.globalAlpha = 0.55 * pulse;
        ctx.fillStyle = glowAccent;
        ctx.beginPath();
        ctx.arc(top.x, top.y, topR * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(top.x, top.y, topR * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(14, 116, 178, 0.88)';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + this.time * 0.3 + p.phase;
          const vx = top.x + Math.cos(a) * topR;
          const vy = top.y + Math.sin(a) * topR;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = glowAccent;
        ctx.globalAlpha = 0.8 * pulse;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /**
   * 渲染前景 3D 体积阳光束、近镜头景深光斑、立体气泡、鱼潮巨浪与全屏冰冻
   */
  renderWaterSurfaceOverlay(ctx, freezeTimer = 0, tideWipe = null) {
    // 1. 合并为单次 screen 混合通道绘制 3D 体积阳光柱 + 景深悬浮能量光斑（性能更丝滑）
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rays = [
      { baseX: 220, phase: 0.2, scale: 1.05, alpha: 0.34 },
      { baseX: 660, phase: 1.7, scale: 1.25, alpha: 0.4 },
      { baseX: 1120, phase: 3.1, scale: 1.1, alpha: 0.34 }
    ];
    for (const r of rays) {
      const sway = Math.sin(this.time * 0.55 + r.phase) * 42;
      const rx = r.baseX + sway + this.camX * 48;
      ctx.globalAlpha = r.alpha * (0.78 + 0.22 * Math.sin(this.time * 0.9 + r.phase));
      ctx.drawImage(this.raySprite, rx - 120 * r.scale, -30, 240 * r.scale, STAGE.HEIGHT + 60);
    }

    for (const s of this.spores3D) {
      const sx = s.x + this.camX * 54 * s.depth;
      const sy = s.y + this.camY * 36 * s.depth;
      const alpha = (0.28 + 0.32 * Math.sin(this.time * 2.2 + s.phase)) * Math.min(1, s.depth);
      ctx.globalAlpha = alpha;
      const d = s.r * 2.6;
      ctx.drawImage(this.bokehSprite, sx - d * 0.5, sy - d * 0.5, d, d);
    }
    ctx.restore();

    // 3. 3D 分层上升气泡（前景气泡更快更大）
    ctx.save();
    for (const b of this.bubbles) {
      const bx = b.x + Math.sin(this.time * 1.9 + b.phase) * b.wobble + this.camX * 38 * b.depth;
      const by = b.y + this.camY * 24 * b.depth;
      const d = b.r * 2;
      ctx.globalAlpha = 0.45 + b.depth * 0.45;
      ctx.drawImage(this.bubbleSprite, bx - b.r, by - b.r, d, d);
    }
    ctx.restore();

    if (tideWipe) {
      const sweepX = STAGE.WIDTH * (1 - tideWipe.progress);
      ctx.save();
      const waveGrad = ctx.createLinearGradient(sweepX - 110, 0, sweepX + 190, 0);
      waveGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      waveGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.92)');
      waveGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.6)');
      waveGrad.addColorStop(1, 'rgba(2, 132, 199, 0)');
      ctx.fillStyle = waveGrad;
      ctx.fillRect(sweepX - 110, 0, 300, STAGE.HEIGHT);
      ctx.restore();
    }

    if (freezeTimer > 0) {
      const alpha = Math.min(1, freezeTimer / 0.8);
      ctx.save();
      ctx.fillStyle = `rgba(56, 189, 248, ${0.18 * alpha})`;
      ctx.fillRect(0, 0, STAGE.WIDTH, STAGE.HEIGHT);
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.65 * alpha})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, STAGE.WIDTH - 14, STAGE.HEIGHT - 14);
      ctx.restore();
    }
  }
}
