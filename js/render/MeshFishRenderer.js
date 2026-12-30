import { FISH_BY_ID } from '../../shared/fishCatalog.js';
import { evaluateFishPose } from '../../shared/pathMath.js';

// 侧视图 3D 鱼种在向左游动时需要上下翻转以保持鱼背朝上；俯视物种（乌龟、魔鬼鱼、大金鲨等）无需翻转
const SIDE_VIEW_SPECIES = new Set(['clownfish', 'sardine', 'puffer', 'angelfish', 'jellyfish', 'bombcrab', 'swordfish']);

export class MeshFishRenderer {
  constructor(assets) {
    this.assets = assets;
    // 预烘焙 5 种柔和光晕贴图，彻底消除每帧 createRadialGradient
    this.haloSprites = {
      cyan: this._bakeHalo('rgba(34, 211, 238, 0.42)'),
      orange: this._bakeHalo('rgba(249, 115, 22, 0.42)'),
      gold: this._bakeHalo('rgba(251, 191, 36, 0.42)'),
      purple: this._bakeHalo('rgba(192, 132, 252, 0.46)'),
      pink: this._bakeHalo('rgba(244, 114, 182, 0.44)')
    };
  }

  _bakeHalo(color) {
    const size = 128;
    const h = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(h, h, 8, h, h, h);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h, h, h, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  _getRenderDimensions(spec, fish, oceanTime) {
    const meta = this.assets.getSheetMeta(spec.id);
    const puffScale = oceanTime < (fish.puffUntil || 0) ? 1.38 : 1.0;

    // 严格保持原版 3D 精灵的原生宽高比，彻底杜绝压扁或拉长变形
    const baseLen = spec.length * (spec.isMeshAnimated ? 1.12 : 1.18) * (puffScale > 1 ? 1.12 : 1.0);
    if (!spec.isMeshAnimated && meta && meta.cellW > 0 && meta.cellH > 0) {
      const aspect = meta.cellH / meta.cellW;
      return {
        drawW: baseLen,
        drawH: baseLen * aspect * (puffScale > 1 ? 1.15 : 1.0),
        puffScale
      };
    }
    const img = this.assets.get(`fish_${spec.id}`);
    if (img && img.width > 0 && img.height > 0) {
      return {
        drawW: baseLen,
        drawH: baseLen * (img.height / img.width) * (puffScale > 1 ? 1.12 : 1.0),
        puffScale
      };
    }
    return {
      drawW: baseLen,
      drawH: spec.width * puffScale,
      puffScale
    };
  }

  /**
   * 第一遍：直接复用本帧已计算好的 activeItems（零重复轨迹计算、零临时数组分配）
   */
  renderAllShadows(ctx, activeItems, oceanTime) {
    for (let i = 0; i < activeItems.length; i++) {
      const { fish, spec, pose } = activeItems[i];
      const shadowCanvas = this.assets.getShadow(`fish_${spec.id}`);
      if (!shadowCanvas) continue;

      const { drawW, drawH } = this._getRenderDimensions(spec, fish, oceanTime);
      const off = spec.shadowOffset || 16;
      const flipY = SIDE_VIEW_SPECIES.has(spec.id) && Math.cos(pose.heading) < 0 ? -1 : 1;

      ctx.save();
      ctx.translate(pose.x + off * 0.55, pose.y + off);
      ctx.rotate(pose.heading);
      ctx.scale(1, flipY);
      ctx.globalAlpha = spec.tier === 'boss' ? 0.52 : 0.38;
      ctx.drawImage(shadowCanvas, -drawW * 0.55, -drawH * 0.55, drawW * 1.1, drawH * 1.1);
      ctx.restore();
    }
  }

  /**
   * 第二遍：使用原版电玩城 8 帧 3D 精灵逐帧动画渲染海洋生物
   */
  renderAllFishes(ctx, activeItems, oceanTime, swimClock, frozen = false) {
    this._renderGroupGoldChains(ctx, activeItems, swimClock);

    for (let i = 0; i < activeItems.length; i++) {
      const { fish, spec, pose } = activeItems[i];
      this._renderSingleFish(ctx, fish, spec, pose, oceanTime, swimClock, frozen);
    }
  }

  _renderGroupGoldChains(ctx, items, clock) {
    const groups = new Map();
    for (const item of items) {
      if (item.fish.groupUid) {
        if (!groups.has(item.fish.groupUid)) groups.set(item.fish.groupUid, []);
        groups.get(item.fish.groupUid).push(item);
      }
    }

    for (const list of groups.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => a.fish.spawnTime - b.fish.spawnTime);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 6;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -clock * 55;
      ctx.beginPath();
      list.forEach((it, idx) => {
        if (idx === 0) ctx.moveTo(it.pose.x, it.pose.y);
        else ctx.lineTo(it.pose.x, it.pose.y);
      });
      ctx.stroke();

      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  _renderSingleFish(ctx, fish, spec, pose, oceanTime, swimClock, frozen) {
    const sheet = this.assets.get(`sheet_${spec.id}`);
    const fallbackImg = this.assets.get(`fish_${spec.id}`);
    if (!sheet && !fallbackImg) return;

    const { drawW, drawH } = this._getRenderDimensions(spec, fish, oceanTime);

    // 1. 经典《捕鱼达人》特色金盘：一网打尽 / 大三元 / 大四喜
    if (fish.specialTag) {
      this._renderSpecialDisc(ctx, pose.x, pose.y, Math.max(drawW, drawH) * 0.56, fish.specialTag, swimClock);
    }

    // 2. 特殊功能鱼、神话瑞兽与 BOSS 炫彩气场光环（预烘焙贴图 drawImage，零每帧渐变）
    if (spec.special === 'lightning') {
      const r = Math.max(drawW, drawH) * 0.72;
      ctx.drawImage(this.haloSprites.cyan, pose.x - r, pose.y - r, r * 2, r * 2);
    } else if (spec.special === 'bomb') {
      const r = Math.max(drawW, drawH) * 0.72;
      ctx.drawImage(this.haloSprites.orange, pose.x - r, pose.y - r, r * 2, r * 2);
    } else if (spec.special === 'vortex') {
      const r = Math.max(drawW, drawH) * 0.74;
      ctx.drawImage(this.haloSprites.purple, pose.x - r, pose.y - r, r * 2, r * 2);
    } else if (spec.special === 'mermaid') {
      const r = Math.max(drawW, drawH) * 0.7;
      ctx.drawImage(this.haloSprites.pink, pose.x - r, pose.y - r, r * 2, r * 2);
    } else if (spec.tier === 'boss' || spec.id === 'goldshark' || spec.id === 'goldtoad') {
      const r = Math.max(drawW, drawH) * 0.72;
      ctx.drawImage(this.haloSprites.gold, pose.x - r, pose.y - r, r * 2, r * 2);
    }

    // 3. 播放原版 8 帧 3D 丝滑逐帧游动动画
    const meta = this.assets.getSheetMeta(spec.id);
    const frameCount = meta.frames || 8;
    const fps = spec.tier === 'boss' ? 9.5 : 10.5 + (spec.speed / 65);
    const frameIdx = Math.floor(swimClock * fps + (fish.uid % frameCount)) % frameCount;
    const flipY = SIDE_VIEW_SPECIES.has(spec.id) && Math.cos(pose.heading) < 0 ? -1 : 1;

    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.heading);
    ctx.scale(1, flipY);

    if (sheet && meta.cellW > 0 && !spec.isMeshAnimated) {
      const sx = frameIdx * meta.cellW;
      ctx.drawImage(sheet, sx, 0, meta.cellW, meta.cellH, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

      if (fish.hitFlash > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fish.hitFlash * 0.45;
        ctx.drawImage(sheet, sx, 0, meta.cellW, meta.cellH, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
      }
    } else if (fallbackImg) {
      this._drawSkeletalWaveSprite(ctx, fallbackImg, spec, fish, drawW, drawH, swimClock);
    }

    // 冰冻透明冰晶罩
    if (frozen) {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.78)';
      ctx.fillStyle = 'rgba(125, 211, 252, 0.18)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, drawW * 0.48, drawH * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * 60FPS 高速多段骨骼波浪蒙皮动画：让美人鱼尾、神龙金身、深海巨章触手与黄金蟾腿自然摆动
   */
  _drawSkeletalWaveSprite(ctx, img, spec, fish, drawW, drawH, swimClock) {
    const phase = swimClock * (spec.id === 'shenlong' ? 6.8 : spec.id === 'goldtoad' ? 5.2 : 6.0) + (fish.uid % 11);
    const slices = spec.id === 'shenlong' ? 14 : spec.id === 'mermaid' ? 12 : spec.id === 'kraken' ? 10 : 8;
    const amp =
      spec.id === 'shenlong'
        ? drawH * 0.22
        : spec.id === 'mermaid'
          ? drawH * 0.16
          : spec.id === 'kraken'
            ? drawH * 0.14
            : drawH * 0.06;
    const waveLen = spec.id === 'shenlong' ? 5.6 : spec.id === 'mermaid' ? 3.8 : 4.2;

    const pulseScale = spec.id === 'goldtoad' ? 1 + Math.sin(phase) * 0.04 : 1;
    const sw = img.width / slices;
    const dw = (drawW * pulseScale) / slices;
    const dh = drawH * pulseScale;
    const startX = -drawW * pulseScale * 0.5;

    const drawSlices = () => {
      for (let i = 0; i < slices; i++) {
        // i=0 是左侧尾部/触手，i=slices-1 是右侧头部（头部稳、尾部摆动幅度递增）
        const ratio = i / (slices - 1);
        const flex = Math.pow(1 - ratio, spec.id === 'shenlong' ? 1.05 : 1.35);
        const dy = Math.sin(phase - (1 - ratio) * waveLen) * amp * flex;
        ctx.drawImage(
          img,
          i * sw,
          0,
          sw + 0.6,
          img.height,
          startX + i * dw,
          -dh * 0.5 + dy,
          dw + 0.8,
          dh
        );
      }
    };

    drawSlices();

    if (fish.hitFlash > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fish.hitFlash * 0.45;
      drawSlices();
      ctx.restore();
    }
  }

  _renderSpecialDisc(ctx, x, y, radius, specialTag, clock) {
    const r = Math.max(40, radius);
    const isNetAll = specialTag === 'net_all';
    const primary = isNetAll ? '#34d399' : '#fbbf24';
    const secondary = isNetAll ? '#fde047' : '#ef4444';
    const label = isNetAll ? '一网打尽' : specialTag === 'si_xi' ? '大四喜' : '大三元';

    ctx.save();
    ctx.translate(x, y);

    const g = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.25);
    g.addColorStop(0, isNetAll ? 'rgba(16, 185, 129, 0.42)' : 'rgba(245, 158, 11, 0.48)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(clock * 2.2);
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(-clock * 1.6);
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = isNetAll ? 'rgba(6, 78, 59, 0.92)' : 'rgba(127, 29, 29, 0.92)';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-30, r - 10, 60, 18, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, r - 1);

    ctx.restore();
  }

  _renderBioHalo(ctx, x, y, r, color) {
    ctx.save();
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  renderPreview(canvas, spec) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 195;
    const cssH = canvas.clientHeight || 84;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const img = this.assets.get(`fish_${spec.id}`);
    if (!img) return;

    const scale = Math.min((cssW * 0.84) / img.width, (cssH * 0.84) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (cssW - dw) * 0.5, (cssH - dh) * 0.5, dw, dh);
  }
}
