import { SEAT_LAYOUTS, CANNON_TIERS, GAME_RULES } from '../../shared/constants.js';

export class ArcadeTurretRenderer {
  constructor(assets) {
    this.assets = assets;
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
  }

  renderAllSeats(ctx, { seats, mySeatIndex, hostPlayerId, fishPoses, activeLasers, emotes }) {
    for (let idx = 0; idx < SEAT_LAYOUTS.length; idx++) {
      const s = seats[idx];
      if (!s) continue;
      if (s.lockedFishUid && fishPoses.has(s.lockedFishUid)) {
        const target = fishPoses.get(s.lockedFishUid);
        this._renderLockReticle(ctx, SEAT_LAYOUTS[idx], target, idx === mySeatIndex);
      }
    }

    for (const [seatIdx, laser] of activeLasers.entries()) {
      const layout = SEAT_LAYOUTS[seatIdx];
      if (layout && laser.timer > 0) {
        this._renderSuperLaserBeam(ctx, layout, laser);
      }
    }

    for (let idx = 0; idx < SEAT_LAYOUTS.length; idx++) {
      const layout = SEAT_LAYOUTS[idx];
      const state = seats[idx];
      if (!state) {
        this._renderEmptySeat(ctx, layout);
      } else {
        this._renderOccupiedSeat(ctx, layout, state, idx === mySeatIndex, state.playerId === hostPlayerId);
      }
    }

    for (const [seatIdx, bubble] of emotes.entries()) {
      if (bubble.timer > 0) {
        this._renderEmoteBubble(ctx, SEAT_LAYOUTS[seatIdx], bubble);
      }
    }
  }

  /**
   * 极简轻透入座微标签（彻底告别漂浮在海中央的笨重深色大圆盘，还给玩家 100% 辽阔海面！）
   */
  _renderEmptySeat(ctx, layout) {
    const isBottom = layout.row === 'bottom';
    // 向边缘轻贴，绝不遮挡游鱼与顶部通知流，点击原炮位区域仍可无缝入座
    const py = isBottom ? layout.y + 26 : layout.y - 40;
    ctx.save();
    ctx.translate(layout.x, py);

    ctx.fillStyle = 'rgba(6, 20, 42, 0.42)';
    ctx.beginPath();
    ctx.roundRect(-42, -13, 84, 26, 13);
    ctx.fill();

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.font = '700 11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const shortName = layout.name.split('·')[0];
    ctx.fillText(`+ ${shortName}`, 0, 0.5);

    ctx.restore();
  }

  /**
   * 极简重工圆形光环炮台 + 紧致悬浮磨砂铭牌（剔除笨重 335px 长条矩形与塑料扁金币堆）
   */
  _renderOccupiedSeat(ctx, layout, state, isMe, isHost) {
    const tier = CANNON_TIERS[state.tierIndex] || CANNON_TIERS[0];
    const baseImg = this.assets.get('turret_base');
    const barrelImg = this.assets.get('turret_barrel');
    const recoil = state.recoil || 0;
    const muzzleFlash = state.muzzleFlash || 0;

    ctx.save();
    ctx.translate(layout.x, layout.y);

    // 1. 高能 3D 立体电磁涡轮光盘（高倍炮/狂暴时极速旋转并喷射电浆光环！）
    ctx.save();
    const isHighTier = (state.tierIndex || 0) >= 4;
    const spinSpeed = state.frenzyActive ? 3.8 : isHighTier ? 1.8 : 0.75;

    // 底层轻量热能光晕（零每帧渐变分配，6 人满座开火同样丝滑）
    if (isMe || isHighTier || state.frenzyActive) {
      ctx.fillStyle = state.frenzyActive ? 'rgba(249, 115, 22, 0.26)' : `${tier.color}24`;
      ctx.beginPath();
      ctx.arc(0, 0, state.frenzyActive ? 78 : isHighTier ? 70 : 64, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(4, 14, 32, 0.78)';
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = state.frenzyActive ? '#fb923c' : isMe ? '#fbbf24' : 'rgba(186, 230, 253, 0.35)';
    ctx.stroke();

    // 反向双层机甲能量涡轮环
    if (isMe || isHighTier) {
      const pulseR = 63 + Math.sin(this.time * (state.frenzyActive ? 12 : 5)) * 2.8;
      ctx.save();
      ctx.rotate(this.time * spinSpeed);
      ctx.strokeStyle = state.frenzyActive ? '#fde047' : tier.color;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([20, 10, 6, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(-this.time * spinSpeed * 1.4);
      ctx.strokeStyle = '#fef08a';
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([10, 22]);
      ctx.beginPath();
      ctx.arc(0, 0, pulseR + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 2. 3D 精密黄铜齿轮底座
    if (baseImg) {
      ctx.save();
      ctx.rotate(this.time * 0.2 * (layout.seatIndex % 2 === 0 ? 1 : -1));
      ctx.drawImage(baseImg, -52, -52, 104, 104);
      ctx.restore();
    }

    // 3. 3D 炮塔与炮口辉光
    ctx.save();
    ctx.rotate(state.angle);
    const scale = 0.82 + state.tierIndex * 0.045;
    const rx = -recoil;

    if (state.frenzyActive) {
      const fg = ctx.createRadialGradient(rx, 0, 14, rx, 0, 68);
      fg.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
      fg.addColorStop(0.5, 'rgba(249, 115, 22, 0.55)');
      fg.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(rx, 0, 68, 0, Math.PI * 2);
      ctx.fill();
    }

    if (barrelImg) {
      const bw = 128 * scale;
      const bh = 82 * scale;
      ctx.drawImage(barrelImg, -bw * 0.36 + rx, -bh * 0.5, bw, bh);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const cg = ctx.createRadialGradient(rx, 0, 2, rx, 0, 26 * scale);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.45, tier.color);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(rx, 0, 26 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (muzzleFlash > 0.04) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = muzzleFlash;
      const mx = 74 * scale + rx;
      const mg = ctx.createRadialGradient(mx, 0, 2, mx, 0, 34 * muzzleFlash);
      mg.addColorStop(0, '#ffffff');
      mg.addColorStop(0.42, '#fde047');
      mg.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, 0, 34 * muzzleFlash, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 4. 炮心紧致倍率徽章
    ctx.fillStyle = 'rgba(6, 16, 36, 0.88)';
    ctx.beginPath();
    ctx.roundRect(-24, -11, 48, 22, 11);
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = tier.color;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${tier.cost}炮`, 0, 0.5);

    // 5. 紧凑悬浮玩家信息翼卡（极简、清晰、不冗长）
    this._renderPlayerWingBadge(ctx, layout, state, isMe, isHost);

    ctx.restore();
  }

  _renderPlayerWingBadge(ctx, layout, state, isMe, isHost) {
    const isBottom = layout.row === 'bottom';
    const tier = CANNON_TIERS[state.tierIndex] || CANNON_TIERS[0];
    const cardW = 136;
    const cardH = 44;
    const cardX = -202;
    const cardY = isBottom ? -12 : -32;

    ctx.save();
    // 机甲切角棱形底座（尖锐战斗感、金属流金高光边）
    const cut = 10;
    ctx.beginPath();
    ctx.moveTo(cardX + cut, cardY);
    ctx.lineTo(cardX + cardW, cardY);
    ctx.lineTo(cardX + cardW, cardY + cardH - cut);
    ctx.lineTo(cardX + cardW - cut, cardY + cardH);
    ctx.lineTo(cardX, cardY + cardH);
    ctx.lineTo(cardX, cardY + cut);
    ctx.closePath();

    ctx.fillStyle = state.frenzyActive ? 'rgba(68, 14, 14, 0.88)' : 'rgba(5, 16, 38, 0.86)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = state.frenzyActive ? '#fb923c' : isMe ? '#fbbf24' : 'rgba(56, 189, 248, 0.45)';
    ctx.stroke();

    // 左侧斜切高能指示条
    ctx.fillStyle = state.frenzyActive ? '#f97316' : tier.color;
    ctx.fillRect(cardX + 4, cardY + 11, 3.5, cardH - 17);

    // 上行：昵称 + 状态/等级徽标
    const cleanNick = (state.nickname || '猎手').slice(0, 6);
    const titleStr = `${isHost ? '★ ' : ''}${cleanNick}`;
    ctx.font = '800 11px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleStr, cardX + 13, cardY + 13.5);

    const statusBadge = state.frenzyActive
      ? '狂暴!'
      : (state.laserEnergy || 0) >= GAME_RULES.LASER_MAX_ENERGY
        ? '满能!'
        : `Lv.${state.level || 1}`;
    ctx.font = '900 10px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = state.frenzyActive ? '#fb923c' : statusBadge === '满能!' ? '#fde047' : '#38bdf8';
    ctx.textAlign = 'right';
    ctx.fillText(statusBadge, cardX + cardW - 8, cardY + 13.5);

    // 下行：流金大号余额数字
    const rawCoins = Math.max(0, Math.floor(state.coins || 0));
    const coinText =
      rawCoins >= 100000000
        ? `${(rawCoins / 100000000).toFixed(2)}亿`
        : rawCoins >= 1000000
          ? `${(rawCoins / 10000).toFixed(1)}万`
          : rawCoins.toLocaleString();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(cardX + 18, cardY + 30.5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 14.5px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(coinText, cardX + 28, cardY + 31);

    ctx.restore();
  }

  _renderLockReticle(ctx, layout, target, isMe) {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -this.time * 85;
    ctx.moveTo(layout.x, layout.y);
    ctx.lineTo(target.x, target.y);
    ctx.strokeStyle = isMe ? '#fde047' : layout.color;
    ctx.globalAlpha = isMe ? 0.85 : 0.45;
    ctx.lineWidth = isMe ? 2.2 : 1.6;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(target.x, target.y);
    ctx.rotate(this.time * 2.6);
    const r = 30 + Math.sin(this.time * 8) * 3;
    ctx.strokeStyle = isMe ? '#fde047' : layout.color;
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, r, i * (Math.PI * 0.5) + 0.22, (i + 1) * (Math.PI * 0.5) - 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderSuperLaserBeam(ctx, layout, laser) {
    const progress = laser.timer / GAME_RULES.LASER_DURATION;
    const scale = progress > 0.86 ? (1 - progress) / 0.14 : Math.min(1, progress / 0.22);
    const halfW = GAME_RULES.LASER_WIDTH * 0.58 * Math.max(0.2, scale);

    ctx.save();
    ctx.translate(layout.x, layout.y);
    ctx.rotate(laser.angle);
    ctx.globalCompositeOperation = 'screen';

    const grad = ctx.createLinearGradient(0, -halfW, 0, halfW);
    grad.addColorStop(0, 'rgba(255, 0, 128, 0)');
    grad.addColorStop(0.25, 'rgba(251, 191, 36, 0.75)');
    grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.98)');
    grad.addColorStop(0.75, 'rgba(251, 191, 36, 0.75)');
    grad.addColorStop(1, 'rgba(255, 0, 128, 0)');

    ctx.fillStyle = grad;
    ctx.fillRect(54, -halfW, 2200, halfW * 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(54, -halfW * 0.28, 2200, halfW * 0.56);
    ctx.restore();
  }

  _renderEmoteBubble(ctx, layout, bubble) {
    const isBottom = layout.row === 'bottom';
    const bx = layout.x;
    const by = isBottom ? layout.y - 82 : layout.y + 82;

    ctx.save();
    ctx.font = '700 13px "Microsoft YaHei", sans-serif';
    const tw = ctx.measureText(bubble.text).width;
    const bw = tw + 26;
    const bh = 32;

    ctx.fillStyle = 'rgba(8, 22, 46, 0.9)';
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx - bw * 0.5, by - bh * 0.5, bw, bh, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bx, by);
    ctx.restore();
  }
}
