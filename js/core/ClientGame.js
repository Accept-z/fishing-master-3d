import {
  STAGE,
  GAME_RULES,
  SEAT_LAYOUTS,
  CANNON_TIERS
} from '../../shared/constants.js';
import { FISH_BY_ID } from '../../shared/fishCatalog.js';
import {
  clampSeatAngle,
  evaluateFishPose,
  fishIntersectsCircle,
  stepBulletPhysics
} from '../../shared/pathMath.js';
import { RealisticOceanRenderer } from '../render/RealisticOceanRenderer.js';
import { MeshFishRenderer } from '../render/MeshFishRenderer.js';
import { ArcadeTurretRenderer } from '../render/ArcadeTurretRenderer.js';
import { Net } from '../entities/Net.js';
import { EffectsManager } from '../entities/Effects.js';

export class ClientGame {
  constructor({ canvas, assets, profile, socket, audio, uiCallbacks }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
    this.assets = assets;
    this.profile = profile;
    this.socket = socket;
    this.audio = audio;
    this.ui = uiCallbacks;

    this.oceanRenderer = new RealisticOceanRenderer(assets);
    this.oceanRenderer.setTheme(profile.data.themeId || 'classic');
    this.fishRenderer = new MeshFishRenderer(assets);
    this.turretRenderer = new ArcadeTurretRenderer(assets);
    this.effects = new EffectsManager();

    // 视口到 1600x900 逻辑电玩城台面的坐标变换参数
    this.viewWidth = window.innerWidth;
    this.viewHeight = window.innerHeight;
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.scaleX = 1;
    this.scaleY = 1;
    this.bulletSprites = new Map();

    // 房间同步状态
    this.inRoom = false;
    this.roomCode = '';
    this.roomName = '';
    this.lootMode = 'steal';
    this.hostPlayerId = null;
    this.mySeatIndex = 0;
    this.mapIndex = 0;
    this.oceanTime = 0;
    this.swimClock = 0;
    this.freezeTimer = 0;
    this.waveCountdown = 90;
    this.tideWipe = null;

    this.seats = Array(GAME_RULES.MAX_PLAYERS).fill(null);
    this.fishes = new Map(); // uid -> fishDesc
    this.dyingFishes = []; // 经典《捕鱼达人》被网住后挣扎翻滚再爆金币动画队列
    this.bullets = new Map(); // uid -> bullet
    this.nets = [];
    this.activeLasers = new Map(); // seatIndex -> { angle, timer }
    this.emotes = new Map(); // seatIndex -> { text, timer }

    // 本地交互控制
    this.aimStageX = STAGE.WIDTH * 0.5;
    this.aimStageY = STAGE.HEIGHT * 0.45;
    this.isPointerHolding = false;
    this.autoFire = false;
    this.laserArmed = false;
    this.localFireCooldown = 0;
    this.aimSendAcc = 0;
    this.lastSentAngle = null;
    this.hudAcc = 0;
    this.fpsFrames = 0;
    this.fpsAcc = 0;
    this.currentFps = 60;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.hitStopTimer = 0;
    this.bossInfo = null;
    this.activeEvent = null;
    this.goldRainAcc = 0;

    // 主大厅实景动态展示鱼群（未进房间时在 3D 大厅背后优雅巡游，一进页面即惊艳！）
    this.lobbyShowcaseFishes = this._buildLobbyShowcaseFishes();

    this.mySkills = {
      freeze: { active: 0, cd: 0 },
      lock: { active: 0, cd: 0 },
      frenzy: { active: 0, cd: 0 }
    };
    this.reliefActive = false;
    this.reliefSec = 5;

    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(width, height) {
    this.viewWidth = width;
    this.viewHeight = height;
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);

    // 100% 全屏铺满电玩城海面，彻底消除上下/左右空边留白
    this.scaleX = width / STAGE.WIDTH;
    this.scaleY = height / STAGE.HEIGHT;
  }

  clientToStage(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / this.scaleX,
      y: (clientY - rect.top) / this.scaleY
    };
  }

  start() {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      this.update(dt);
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  get mySeat() {
    return this.seats[this.mySeatIndex] || null;
  }

  get isHost() {
    return Boolean(this.hostPlayerId && this.hostPlayerId === this.profile.playerId);
  }

  // ==================== 接收服务端权威消息 ====================
  onServerMessage(msg) {
    switch (msg.type) {
      case 'room_joined': {
        this.inRoom = true;
        this.roomCode = msg.roomCode;
        this.roomName = msg.roomName;
        this.lootMode = msg.lootMode;
        this.hostPlayerId = msg.hostPlayerId;
        this.mySeatIndex = msg.mySeatIndex;
        this.mapIndex = msg.mapIndex || 0;
        this.oceanTime = msg.oceanTime || 0;
        this.freezeTimer = msg.freezeTimer || 0;
        this.waveCountdown = msg.waveCountdown || 90;
        this.activeEvent = msg.activeEvent || null;
        this.tideWipe = null;

        this._applyFullSeats(msg.seats);
        this.fishes.clear();
        for (const f of msg.fishes || []) {
          this.fishes.set(f.uid, { ...f, hitFlash: 0 });
        }
        this.bullets.clear();
        for (const b of msg.bullets || []) {
          this.bullets.set(b.uid, { ...b, trail: [] });
        }

        const myLayout = SEAT_LAYOUTS[this.mySeatIndex];
        this.effects.setVaultTarget(myLayout.x, myLayout.y);
        this.ui.onEnteredRoom?.({
          roomCode: this.roomCode,
          roomName: this.roomName,
          lootMode: this.lootMode,
          isHost: this.isHost
        });
        this._syncHud();
        break;
      }

      case 'seat_switched': {
        this.mySeatIndex = msg.mySeatIndex;
        const myLayout = SEAT_LAYOUTS[this.mySeatIndex];
        this.effects.setVaultTarget(myLayout.x, myLayout.y);
        this._syncHud();
        break;
      }

      case 'seats_update': {
        this.hostPlayerId = msg.hostPlayerId;
        if (msg.lootMode) this.lootMode = msg.lootMode;
        this._applyFullSeats(msg.seats);
        if (msg.toast) this.ui.onToast?.(msg.toast);
        this._syncHud();
        break;
      }

      case 'loot_mode_changed': {
        this.lootMode = msg.lootMode;
        if (msg.toast) this.ui.onToast?.(msg.toast);
        this._syncHud();
        break;
      }

      case 'toast': {
        if (msg.text) this.ui.onToast?.(msg.text);
        break;
      }

      case 'room_tick': {
        // 平滑校正海洋权威时钟
        const diff = msg.oceanTime - this.oceanTime;
        if (Math.abs(diff) > 0.35) {
          this.oceanTime = msg.oceanTime;
        } else {
          this.oceanTime += diff * 0.25;
        }
        this.freezeTimer = msg.freezeTimer;
        this.waveCountdown = msg.waveCountdown;
        this.bossInfo = msg.bossInfo || null;
        this.activeEvent = msg.activeEvent || null;

        if (Array.isArray(msg.seats)) {
          msg.seats.forEach((sc, idx) => {
            if (!sc) {
              this.seats[idx] = null;
              return;
            }
            if (this.seats[idx]) {
              Object.assign(this.seats[idx], {
                coins: sc.coins,
                level: sc.level,
                xp: sc.xp,
                tierIndex: sc.tierIndex,
                laserEnergy: sc.laserEnergy,
                lockedFishUid: sc.lockedFishUid,
                frenzyActive: sc.frenzyActive,
                sessionWon: sc.sessionWon,
                bigCatches: sc.bigCatches
              });
            }
            if (idx === this.mySeatIndex) {
              this.mySkills = sc.skills || this.mySkills;
              this.reliefActive = Boolean(sc.reliefActive);
              this.reliefSec = sc.reliefSec || 5;
              this.profile.syncAuthoritativeBalance({
                coins: sc.coins,
                level: sc.level,
                xp: sc.xp
              });
            }
          });
        }
        break;
      }

      case 'player_aim': {
        const s = this.seats[msg.seatIndex];
        if (s && msg.seatIndex !== this.mySeatIndex) {
          // 队友炮台使用目标角度平滑插值，跨网联机也 60FPS 丝滑转动
          s.targetAngle = msg.angle;
        }
        break;
      }

      case 'player_tier': {
        const s = this.seats[msg.seatIndex];
        if (s) {
          s.tierIndex = msg.tierIndex;
          if (msg.seatIndex === this.mySeatIndex) {
            this.audio.playCannonSwitch();
            this._syncHud();
          }
        }
        break;
      }

      case 'player_lock': {
        const s = this.seats[msg.seatIndex];
        if (s) s.lockedFishUid = msg.lockedFishUid;
        break;
      }

      case 'bullets_fired': {
        const s = this.seats[msg.seatIndex];
        if (s) {
          s.tierIndex = msg.tierIndex;
          if (msg.seatIndex !== this.mySeatIndex) s.targetAngle = msg.angle;
          s.coins = msg.coins;
          s.laserEnergy = msg.laserEnergy;
          s.recoil = 15;
          s.muzzleFlash = 1.0;
        }
        if (msg.seatIndex === this.mySeatIndex) {
          this.profile.syncAuthoritativeBalance({ coins: msg.coins });
          this.audio.playShoot((msg.tierIndex || 0) + 1, Boolean(s?.frenzyActive));
          if ((msg.tierIndex || 0) >= 4) {
            this.effects.triggerShake(2.4 + (msg.tierIndex - 4) * 1.1, 0.09);
          }
        } else {
          this.audio.playNetHit();
        }
        const seatLayout = SEAT_LAYOUTS[msg.seatIndex];
        const tierObj = CANNON_TIERS[msg.tierIndex] || CANNON_TIERS[0];
        if (seatLayout) {
          const mx = seatLayout.x + Math.cos(msg.angle) * 68;
          const my = seatLayout.y + Math.sin(msg.angle) * 68;
          this.effects.spawnWaterRipple(mx, my, 46 + (msg.tierIndex || 0) * 6, tierObj.color);
        }
        for (const b of msg.bullets || []) {
          this.bullets.set(b.uid, { ...b, trail: [] });
        }
        break;
      }

      case 'laser_fired': {
        const s = this.seats[msg.seatIndex];
        if (s) {
          s.laserEnergy = 0;
          s.angle = msg.angle;
          s.recoil = 22;
          s.muzzleFlash = 1.0;
        }
        if (msg.seatIndex === this.mySeatIndex) {
          this.laserArmed = false;
        }
        this.activeLasers.set(msg.seatIndex, {
          angle: msg.angle,
          timer: msg.duration || GAME_RULES.LASER_DURATION
        });
        this.audio.playLaser();
        this.effects.triggerShake(16, 1.15);
        this.effects.triggerScreenFlash('rgba(236, 72, 153, 0.9)', 0.45, 0.35);
        this.ui.onToast?.(`⚡ ${msg.nickname} 发射了超级毁灭激光！`);
        break;
      }

      case 'skill_activated': {
        this.audio.playSkill(msg.skillId);
        if (msg.skillId === 'freeze') {
          this.freezeTimer = msg.freezeTimer;
          this.ui.onToast?.(`❄️ ${msg.nickname} 释放了全屏冰冻！`);
        }
        const s = this.seats[msg.seatIndex];
        if (s) {
          if (msg.skillId === 'lock') s.lockedFishUid = msg.lockedFishUid;
          if (msg.skillId === 'frenzy') s.frenzyActive = true;
        }
        if (msg.seatIndex === this.mySeatIndex && this.mySkills[msg.skillId]) {
          this.mySkills[msg.skillId].active = msg.duration;
          this.mySkills[msg.skillId].cd = msg.cooldown;
        }
        this._syncHud();
        break;
      }

      case 'fishes_spawned': {
        for (const f of msg.fishes || []) {
          this.fishes.set(f.uid, { ...f, hitFlash: 0 });
        }
        break;
      }

      case 'fishes_hit': {
        for (const item of msg.fishes || []) {
          const f = this.fishes.get(item.uid);
          if (f) {
            const wasPuffed = this.oceanTime < (f.puffUntil || 0);
            f.hitFlash = 1.0;
            f.puffUntil = item.puffUntil;
            // 刺豚（河豚）受击鼓气瞬间播放专属滑稽音效
            if (f.specId === 'puffer' && !wasPuffed && this.oceanTime < (f.puffUntil || 0)) {
              this.audio.playCreatureSound('puffer', 'hit');
            }
          }
        }
        break;
      }

      case 'net_explode': {
        this.bullets.delete(msg.bulletUid);
        const tier = CANNON_TIERS[msg.tierIndex] || CANNON_TIERS[0];
        const net = new Net({
          x: msg.x,
          y: msg.y,
          radius: tier.netRadius,
          color: tier.color,
          accent: tier.accent
        });
        net.isMine = msg.seatIndex === this.mySeatIndex;
        this.nets.push(net);
        this.effects.spawnHitSparks(msg.x, msg.y, tier.accent, net.isMine ? 10 : 5);
        if (net.isMine) {
          this.effects.spawnWaterRipple(msg.x, msg.y, tier.netRadius * 1.1, tier.color);
        }
        break;
      }

      case 'fishes_captured': {
        this._handleCapturesPacket(msg);
        break;
      }

      case 'tide_wipe': {
        this.tideWipe = {
          progress: 0,
          duration: msg.duration || 1.45,
          nextMapIndex: msg.nextMapIndex
        };
        this.audio.playTideWave();
        this.ui.onBanner?.('tide', {
          title: '🌊 深海巨浪清场 · 正在切换新海域！',
          sub: msg.byNickname ? `由 ${msg.byNickname} 吹响鱼潮号角` : '准备好高倍重炮迎击整齐阵型'
        });
        break;
      }

      case 'tide_started': {
        this.tideWipe = null;
        this.mapIndex = msg.mapIndex;
        this.oceanTime = msg.oceanTime;
        this.fishes.clear();
        for (const f of msg.fishes || []) {
          this.fishes.set(f.uid, { ...f, hitFlash: 0 });
        }
        this.ui.onBanner?.('tide', { title: msg.title, sub: msg.sub });
        break;
      }

      case 'boss_alert':
      case 'boss_spawned': {
        if (msg.fishes) {
          for (const f of msg.fishes) {
            this.fishes.set(f.uid, { ...f, hitFlash: 0 });
          }
        }
        this.audio.playBossAlert();
        this.effects.triggerShake(10, 0.6);
        this.ui.onBanner?.('boss', {
          bossSpecId: msg.bossSpecId || 'dragonboss',
          bossName: msg.bossName || '黄金双髻鲨王',
          bossMultiplier: msg.bossMultiplier || 250
        });
        break;
      }

      case 'random_event_started': {
        this.activeEvent = msg.event || null;
        if (this.activeEvent) {
          this.audio.playTideWave();
          this.effects.triggerShake(7, 0.35);
          this.effects.triggerScreenFlash(
            this.activeEvent.type === 'thunder_storm'
              ? 'rgba(56, 189, 248, 0.9)'
              : 'rgba(253, 224, 71, 0.95)',
            0.26,
            0.24
          );
          const sub = msg.byNickname
            ? `由 ${msg.byNickname} 触发 · ${this.activeEvent.desc}`
            : this.activeEvent.desc;
          this.ui.onBanner?.('tide', {
            title: `奇遇事件 · ${this.activeEvent.title}`,
            sub
          });
        }
        this._syncHud();
        break;
      }

      case 'random_event_ended': {
        this.activeEvent = null;
        this._syncHud();
        break;
      }

      case 'relief_granted': {
        const s = this.seats[msg.seatIndex];
        if (s) s.coins = msg.coins;
        if (msg.seatIndex === this.mySeatIndex) {
          this.profile.syncAuthoritativeBalance({ coins: msg.coins });
          this.audio.playLevelUp();
          this.audio.speakFunnyVoice('救济金到账，再来大战三百回合！', { pitch: 1.15, rate: 1.22, priority: 4, force: true });
        }
        const layout = SEAT_LAYOUTS[msg.seatIndex];
        this.effects.spawnFloatingText(layout.x, STAGE.HEIGHT * 0.5, `🎁 ${msg.nickname} 获救济金 +${msg.added}`, {
          color: '#fde047',
          size: 24
        });
        break;
      }

      case 'player_emote': {
        this.emotes.set(msg.seatIndex, {
          text: msg.text,
          timer: 3.4
        });
        this.audio.playNetHit();
        break;
      }
    }
  }

  _applyFullSeats(rawSeats) {
    for (let i = 0; i < GAME_RULES.MAX_PLAYERS; i++) {
      const incoming = rawSeats?.[i];
      if (!incoming) {
        this.seats[i] = null;
      } else {
        const prev = this.seats[i] || {};
        this.seats[i] = {
          ...prev,
          ...incoming,
          recoil: prev.recoil || 0,
          muzzleFlash: prev.muzzleFlash || 0
        };
        if (i === this.mySeatIndex) {
          this.profile.syncAuthoritativeBalance({
            coins: incoming.coins,
            level: incoming.level,
            xp: incoming.xp
          });
        }
      }
    }
  }

  _handleCapturesPacket(msg) {
    const killerSeatObj = this.seats[msg.killerSeat];
    if (killerSeatObj) {
      killerSeatObj.laserEnergy = msg.laserEnergy;
    }

    let triggeredBigWin = false;
    let bestBigWinPayload = null;

    for (const cap of msg.captures || []) {
      const deadFish = this.fishes.get(cap.fishUid);
      if (deadFish) {
        const pose = evaluateFishPose(deadFish, this.oceanTime);
        if (pose.active) {
          this.dyingFishes.push({
            specId: cap.specId,
            x: pose.x,
            y: pose.y,
            heading: pose.heading,
            timer: 0,
            duration: cap.multiplier >= 30 ? 0.52 : 0.38
          });
        }
      }
      this.fishes.delete(cap.fishUid);

      // 播放该海洋生物的专属原版搞笑录音（不再在画面弹出文字气泡）
      this.audio.playCreatureSound(cap.specId, 'capture');
      if (cap.multiplier >= 30 || (cap.critMult || 1) >= 3) {
        this.audio.speakCreatureVoice(cap.specId, 'capture', true);
      }

      if (cap.lightningFrom) {
        this.effects.spawnLightningBolt(cap.lightningFrom.x, cap.lightningFrom.y, cap.x, cap.y);
        this.effects.triggerShake(9, 0.3);
        this.audio.playLightning();
      }
      if (cap.special === 'bomb' || cap.special === 'boss') {
        this.effects.spawnExplosion(cap.x, cap.y, cap.special === 'boss' ? 380 : 310);
        this.effects.triggerShake(cap.special === 'boss' ? 14 : 11, 0.42);
        this.effects.triggerScreenFlash('rgba(255, 225, 140, 1)', cap.special === 'boss' ? 0.36 : 0.25, 0.22);
        this.audio.playExplosion();
      } else if (cap.special === 'vortex') {
        this.effects.spawnExplosion(cap.x, cap.y, 370, '#c084fc');
        this.effects.triggerShake(12, 0.38);
        this.effects.triggerScreenFlash('rgba(192, 132, 252, 0.95)', 0.28, 0.22);
        this.audio.playLightning();
      } else if (cap.special === 'mermaid') {
        this.effects.spawnHitSparks(cap.x, cap.y, '#f472b6', 18);
        this.effects.spawnWaterRipple(cap.x, cap.y, 160, '#f472b6');
        this.audio.playSkill();
      }

      const isCrit = (cap.critMult || 1) >= 2;
      if (isCrit) {
        this.effects.triggerShake(cap.critMult >= 3 ? 11 : 7, 0.3);
        this.effects.triggerScreenFlash('rgba(254, 240, 138, 1)', 0.22, 0.16);
        this.effects.spawnCoinFountain(cap.x, cap.y, cap.critMult >= 3 ? 28 : 16);
        this.effects.spawnHitSparks(cap.x, cap.y, '#f43f5e', 14);
      } else if (cap.multiplier >= 30) {
        this.effects.spawnCoinFountain(
          cap.x,
          cap.y,
          cap.specId === 'shenlong' || cap.specId === 'dragonboss' ? 36 : 20
        );
      }

      // 遍历每笔分红/击杀收益，让立体金币分别飞向对应获奖玩家的炮位！
      for (const pay of cap.payouts || []) {
        const seatState = this.seats[pay.seatIndex];
        if (seatState) {
          seatState.coins = pay.coins;
          seatState.level = pay.level;
          seatState.xp = pay.xp;
        }

        const seatLayout = SEAT_LAYOUTS[pay.seatIndex];
        const isMyPayout = pay.seatIndex === this.mySeatIndex;
        if (isMyPayout) {
          this.comboCount += 1;
          this.comboTimer = 2.6;
          this.profile.syncAuthoritativeBalance({
            coins: pay.coins,
            level: pay.level,
            xp: pay.xp
          });
          if (pay.role === 'killer') {
            this.profile.recordLocalPokedex(cap.specId, pay.gold);
          }
          if (pay.leveledUp) {
            this.audio.playLevelUp();
            this.effects.spawnFloatingText(
              STAGE.WIDTH * 0.5,
              STAGE.HEIGHT * 0.4,
              `🎉 升级 Lv.${pay.level} · 奖励 +${pay.bonusCoins} 金币`,
              { color: '#67e8f9', size: 28 }
            );
          }
        }

        const coinNum = cap.specId === 'dragonboss' ? 24 : Math.min(20, Math.ceil(cap.multiplier * 0.35) + 3);
        this._spawnCoinsToTarget(cap.x, cap.y, seatLayout.x, seatLayout.y, coinNum, isMyPayout);

        const roleTag =
          pay.role === 'assist'
            ? `🤝 ${pay.nickname} 助攻分红`
            : cap.tag || (cap.multiplier >= 25 ? `${pay.nickname} 捕获 ${cap.fishName}` : '');

        this.effects.spawnFloatingText(
          cap.x,
          pay.role === 'assist' ? cap.y + 32 : cap.y,
          `+${pay.gold.toLocaleString()}`,
          {
            color: pay.role === 'assist' ? '#67e8f9' : isMyPayout ? '#fde047' : '#cbd5e1',
            size: isCrit ? 38 : cap.multiplier >= 100 ? 36 : cap.multiplier >= 30 ? 29 : 23,
            subText: roleTag,
            isCrit
          }
        );
      }

      // 30倍以上大鱼、或触发「一网打尽 / 大三元 / 大四喜」记录本批最高价值的一条用于播报（避免同批连炸反复叠播奖励音效）
      if (cap.multiplier >= 30 || cap.specialTag) {
        triggeredBigWin = true;
        if (cap.specialTag) {
          this.effects.spawnCoinFountain(cap.x, cap.y, 28);
          this.effects.triggerShake(12, 0.36);
          this.effects.triggerScreenFlash('rgba(253, 224, 71, 0.95)', 0.28, 0.2);
        }
        const specialTitle =
          cap.specialTag === 'net_all'
            ? '🌟 一网打尽全屏收割'
            : cap.specialTag === 'si_xi'
              ? '🎊 大四喜四连爆金'
              : cap.specialTag === 'san_yuan'
                ? '🎊 大三元三连爆金'
                : cap.specId === 'shenlong'
                  ? '🐉 东海黄金神龙至尊大奖'
                  : cap.specId === 'dragonboss'
                    ? '🦈 全房至尊鲨王大奖'
                    : cap.specId === 'kraken'
                      ? '🐙 深渊巨章黑洞横扫'
                      : cap.specId === 'goldtoad'
                        ? '🐸 聚宝黄金蟾暴击大奖'
                        : cap.specId === 'mermaid'
                          ? '🧜 深海美人鱼赐福'
                          : cap.multiplier >= 100
                            ? '👑 百倍大银鲨爆金'
                            : '🔥 超级爆金';
        const modeNote =
          msg.lootMode === 'coop' && (cap.payouts?.length || 0) > 1 ? ' · 合作分红' : '';
        if (!bestBigWinPayload || cap.totalGold > bestBigWinPayload.coins) {
          bestBigWinPayload = {
            tag: specialTitle,
            fishName: `${msg.killerName} 捕获 ${cap.fishName}${modeNote}`,
            coins: cap.totalGold
          };
        }
      }
    }

    if (triggeredBigWin && bestBigWinPayload) {
      this.audio.playBigWin();
      this.ui.onBanner?.('megawin', bestBigWinPayload);
    }

    // 不再每次捕获立刻同步重绘几十个 DOM 节点，统一由 150ms 节流更新彻底消除 DOM 抖动卡顿
    this.hudAcc = Math.max(this.hudAcc, 0.12);
  }

  _spawnCoinsToTarget(startX, startY, targetX, targetY, count, playChime) {
    // 严格限制同屏飞天金币池上限，千炮狂暴连爆也不掉帧
    const budget = Math.max(1, 56 - this.effects.flyingCoins.length);
    const num = Math.min(budget, Math.min(18, Math.max(3, count)));
    for (let i = 0; i < num; i++) {
      const ang = (Math.PI * 2 * i) / num + (Math.random() - 0.5) * 0.35;
      const dist = 24 + Math.random() * 48;
      this.effects.flyingCoins.push({
        startX,
        startY,
        midX: startX + Math.cos(ang) * dist,
        midY: startY + Math.sin(ang) * dist - 20,
        targetX,
        targetY,
        x: startX,
        y: startY,
        timer: -i * 0.024,
        burstDuration: 0.24,
        flyDuration: 0.55 + Math.random() * 0.12,
        spinPhase: Math.random() * Math.PI * 2,
        onArrive:
          i === 0 && playChime
            ? () => {
                this.audio.playCoin(this.comboCount);
                this.ui.onBanner?.('vaultBounce');
              }
            : null
      });
    }
  }

  // ==================== 本地玩家输入动作 ====================
  handleAimClient(clientX, clientY) {
    const pt = this.clientToStage(clientX, clientY);
    this.aimStageX = pt.x;
    this.aimStageY = pt.y;
    this.oceanRenderer.setParallaxAim(pt.x, pt.y);

    const my = this.mySeat;
    if (!my) return;
    const layout = SEAT_LAYOUTS[this.mySeatIndex];
    if (!my.lockedFishUid) {
      my.angle = clampSeatAngle(this.mySeatIndex, Math.atan2(pt.y - layout.y, pt.x - layout.x));
    }
  }

  handlePointerDownClient(clientX, clientY) {
    this.audio.unlock();
    if (!this.inRoom) return;

    const pt = this.clientToStage(clientX, clientY);
    this.aimStageX = pt.x;
    this.aimStageY = pt.y;
    this.oceanRenderer.setParallaxAim(pt.x, pt.y);

    // 1. 点击任意空炮位标签可直接换座
    for (const layout of SEAT_LAYOUTS) {
      const py = layout.row === 'bottom' ? layout.y + 26 : layout.y - 40;
      if (!this.seats[layout.seatIndex] && Math.hypot(pt.x - layout.x, pt.y - py) <= 48) {
        this.socket.send({ type: 'switch_seat', seatIndex: layout.seatIndex });
        return;
      }
    }

    this.isPointerHolding = true;
    const my = this.mySeat;
    if (!my) return;

    const myLayout = SEAT_LAYOUTS[this.mySeatIndex];
    my.angle = clampSeatAngle(this.mySeatIndex, Math.atan2(pt.y - myLayout.y, pt.x - myLayout.x));

    // 2. 若已准备发射毁灭激光炮
    if (this.laserArmed && (my.laserEnergy || 0) >= GAME_RULES.LASER_MAX_ENERGY) {
      this.fireSuperLaser();
      return;
    }

    // 3. 锁定模式下点击大鱼直接切换追踪目标
    if (this.mySkills.lock.active > 0) {
      const clickedUid = this._pickFishAtStagePoint(pt.x, pt.y);
      if (clickedUid) {
        my.lockedFishUid = clickedUid;
        this.socket.send({ type: 'lock_target', fishUid: clickedUid });
      }
    }

    this.requestFire();
  }

  handlePointerUp() {
    this.isPointerHolding = false;
  }

  stepTier(delta) {
    this.audio.unlock();
    const my = this.mySeat;
    if (!my) return;
    const next = ((my.tierIndex + delta) % CANNON_TIERS.length + CANNON_TIERS.length) % CANNON_TIERS.length;
    this.setTier(next);
  }

  setTier(index) {
    if (index < 0 || index >= CANNON_TIERS.length) return;
    const my = this.mySeat;
    if (my) my.tierIndex = index;
    this.socket.send({ type: 'set_tier', tierIndex: index });
    // 不再每次捕获立刻同步重绘几十个 DOM 节点，统一由 150ms 节流更新彻底消除 DOM 抖动卡顿
    this.hudAcc = Math.max(this.hudAcc, 0.12);
  }

  toggleAutoFire() {
    this.audio.unlock();
    this.autoFire = !this.autoFire;
    // 不再每次捕获立刻同步重绘几十个 DOM 节点，统一由 150ms 节流更新彻底消除 DOM 抖动卡顿
    this.hudAcc = Math.max(this.hudAcc, 0.12);
  }

  toggleArmLaser() {
    this.audio.unlock();
    const my = this.mySeat;
    if (!my || (my.laserEnergy || 0) < GAME_RULES.LASER_MAX_ENERGY) return;
    this.laserArmed = !this.laserArmed;
    // 不再每次捕获立刻同步重绘几十个 DOM 节点，统一由 150ms 节流更新彻底消除 DOM 抖动卡顿
    this.hudAcc = Math.max(this.hudAcc, 0.12);
  }

  fireSuperLaser() {
    const my = this.mySeat;
    if (!my || (my.laserEnergy || 0) < GAME_RULES.LASER_MAX_ENERGY) return;
    this.laserArmed = false;
    this.socket.send({ type: 'fire_laser', angle: my.angle });
    // 不再每次捕获立刻同步重绘几十个 DOM 节点，统一由 150ms 节流更新彻底消除 DOM 抖动卡顿
    this.hudAcc = Math.max(this.hudAcc, 0.12);
  }

  activateSkill(skillId) {
    this.audio.unlock();
    if (!this.inRoom) return;
    if ((this.mySkills[skillId]?.cd || 0) > 0) return;
    this.socket.send({ type: 'skill', skillId });
  }

  toggleLootMode() {
    if (!this.inRoom) return;
    const next = this.lootMode === 'steal' ? 'coop' : 'steal';
    this.socket.send({ type: 'set_loot_mode', lootMode: next });
  }

  sendEmote(text) {
    if (!this.inRoom) return;
    this.socket.send({ type: 'emote', text });
  }

  summonTide() {
    if (this.inRoom) this.socket.send({ type: 'summon_tide' });
  }

  summonBoss() {
    if (this.inRoom) this.socket.send({ type: 'summon_boss' });
  }

  triggerRandomEvent() {
    if (this.inRoom) this.socket.send({ type: 'trigger_random_event' });
  }

  leaveRoomToLobby() {
    if (!this.inRoom) return;
    this.inRoom = false;
    this.isPointerHolding = false;
    this.autoFire = false;
    this.laserArmed = false;
    this.roomCode = '';
    this.bossInfo = null;
    this.activeEvent = null;
    this.fishes.clear();
    this.bullets.clear();
    this.nets.length = 0;
    this.dyingFishes.length = 0;
    this.activeLasers.clear();
    this.emotes.clear();
    this.seats = Array(GAME_RULES.MAX_PLAYERS).fill(null);
    this.socket.leaveRoom();
  }

  requestFire() {
    if (!this.inRoom || this.localFireCooldown > 0) return;
    const my = this.mySeat;
    if (!my) return;
    const tier = CANNON_TIERS[my.tierIndex] || CANNON_TIERS[0];
    this.localFireCooldown = tier.fireInterval * (my.frenzyActive ? 0.52 : 1.0);
    this.socket.send({
      type: 'fire',
      angle: my.angle,
      lockedFishUid: this.mySkills.lock.active > 0 ? my.lockedFishUid : null
    });
  }

  // ==================== 60FPS 客户端帧循环（彻底移除停帧卡顿阻塞） ====================
  update(dt) {
    this.oceanRenderer.update(dt);
    this.turretRenderer.update(dt);

    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    } else {
      this.oceanTime += dt;
      this.swimClock += dt;
    }

    if (this.tideWipe) {
      this.tideWipe.progress = Math.min(1, this.tideWipe.progress + dt / this.tideWipe.duration);
    }

    if (this.activeEvent?.type === 'gold_rain') {
      this.goldRainAcc += dt;
      if (this.goldRainAcc >= 0.16) {
        this.goldRainAcc = 0;
        this.effects.spawnRainCoin();
      }
    }

    if (this.localFireCooldown > 0) {
      this.localFireCooldown = Math.max(0, this.localFireCooldown - dt);
    }

    for (const k of ['freeze', 'lock', 'frenzy']) {
      if (this.mySkills[k].active > 0) this.mySkills[k].active = Math.max(0, this.mySkills[k].active - dt);
      if (this.mySkills[k].cd > 0) this.mySkills[k].cd = Math.max(0, this.mySkills[k].cd - dt);
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.comboCount = 0;
    }

    // 炮台后坐力衰减与锁定自动旋转跟随
    for (let idx = 0; idx < this.seats.length; idx++) {
      const s = this.seats[idx];
      if (!s) continue;
      if (s.recoil > 0) s.recoil = Math.max(0, s.recoil - dt * 70);
      if (s.muzzleFlash > 0) s.muzzleFlash = Math.max(0, s.muzzleFlash - dt * 9);

      if (s.lockedFishUid && this.fishes.has(s.lockedFishUid)) {
        const pose = evaluateFishPose(this.fishes.get(s.lockedFishUid), this.oceanTime);
        if (pose.active) {
          const layout = SEAT_LAYOUTS[idx];
          s.angle = clampSeatAngle(idx, Math.atan2(pose.y - layout.y, pose.x - layout.x));
          s.targetAngle = s.angle;
        }
      } else if (idx !== this.mySeatIndex && typeof s.targetAngle === 'number') {
        // 队友炮台平滑插值追随目标角度
        const diff = s.targetAngle - s.angle;
        if (Math.abs(diff) > 0.002) {
          s.angle += diff * Math.min(1, dt * 16);
        } else {
          s.angle = s.targetAngle;
        }
      }
    }

    // 仅在角度实际变化时才上报瞄准包，大幅节省 Render 多人联机带宽与 CPU
    if (this.inRoom && this.mySeat) {
      this.aimSendAcc += dt;
      if (this.aimSendAcc >= 0.075) {
        this.aimSendAcc = 0;
        const rounded = Number(this.mySeat.angle.toFixed(3));
        if (this.lastSentAngle === null || Math.abs(rounded - this.lastSentAngle) > 0.015) {
          this.lastSentAngle = rounded;
          this.socket.send({ type: 'aim', angle: rounded });
        }
      }
      if ((this.isPointerHolding || this.autoFire) && !this.laserArmed) {
        this.requestFire();
      }
    }

    // 鱼群受击闪白衰减与自然过期清理
    for (const [uid, fish] of this.fishes.entries()) {
      if (fish.hitFlash > 0) fish.hitFlash = Math.max(0, fish.hitFlash - dt * 5.5);
      const pose = evaluateFishPose(fish, this.oceanTime);
      if (pose.expired) this.fishes.delete(uid);
    }

    // 子弹本地 60FPS 平滑飞行与边缘反弹预测
    for (const [uid, b] of this.bullets.entries()) {
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 7) b.trail.shift();

      let lockPose = null;
      if (b.lockedFishUid && this.fishes.has(b.lockedFishUid)) {
        lockPose = evaluateFishPose(this.fishes.get(b.lockedFishUid), this.oceanTime);
      }
      const bounced = stepBulletPhysics(b, dt, lockPose);
      if (bounced) {
        const tier = CANNON_TIERS[b.tierIndex] || CANNON_TIERS[0];
        this.effects.spawnHitSparks(b.x, b.y, tier.color, 4);
      }
      if (!b.alive) this.bullets.delete(uid);
    }

    // 激光、气泡、渔网与飞天金币更新
    for (const [idx, l] of this.activeLasers.entries()) {
      l.timer -= dt;
      if (l.timer <= 0) this.activeLasers.delete(idx);
    }
    for (const [idx, em] of this.emotes.entries()) {
      em.timer -= dt;
      if (em.timer <= 0) this.emotes.delete(idx);
    }
    for (let i = this.dyingFishes.length - 1; i >= 0; i--) {
      this.dyingFishes[i].timer += dt;
      if (this.dyingFishes[i].timer >= this.dyingFishes[i].duration) {
        this.dyingFishes.splice(i, 1);
      }
    }
    for (let i = this.nets.length - 1; i >= 0; i--) {
      this.nets[i].update(dt);
      if (!this.nets[i].alive) this.nets.splice(i, 1);
    }
    this._updateEffectsWithPerSeatTargets(dt);

    // 实时真实 FPS 统计（每 0.5s 刷新一次）
    this.fpsFrames += 1;
    this.fpsAcc += dt;
    if (this.fpsAcc >= 0.5) {
      this.currentFps = Math.min(240, Math.round(this.fpsFrames / this.fpsAcc));
      this.fpsFrames = 0;
      this.fpsAcc = 0;
    }

    this.hudAcc += dt;
    if (this.hudAcc >= 0.16) {
      this.hudAcc = 0;
      this._syncHud();
    }
  }

  _updateEffectsWithPerSeatTargets(dt) {
    // 支持每枚金币飞向对应获胜好友的各自座位坐标
    for (let i = this.effects.flyingCoins.length - 1; i >= 0; i--) {
      const c = this.effects.flyingCoins[i];
      if (c.targetX !== undefined) {
        this.effects.setVaultTarget(c.targetX, c.targetY);
      }
      // 交由 EffectsManager 统一推进，此处单独支持多目标插值
      c.timer += dt;
      c.spinPhase += dt * 16;
      if (c.timer < 0) continue;

      if (c.timer <= c.burstDuration) {
        const t = c.timer / c.burstDuration;
        const ease = 1 - (1 - t) * (1 - t);
        c.x = c.startX + (c.midX - c.startX) * ease;
        c.y = c.startY + (c.midY - c.startY) * ease;
      } else {
        const flyT = (c.timer - c.burstDuration) / c.flyDuration;
        if (flyT >= 1) {
          c.onArrive?.();
          this.effects.flyingCoins.splice(i, 1);
          continue;
        }
        const tx = c.targetX ?? this.effects.vaultTarget.x;
        const ty = c.targetY ?? this.effects.vaultTarget.y;
        const e = flyT * flyT;
        const ctrlX = (c.midX + tx) * 0.5;
        const ctrlY = Math.min(c.midY, ty) - 85;
        const u = 1 - e;
        c.x = u * u * c.midX + 2 * u * e * ctrlX + e * e * tx;
        c.y = u * u * c.midY + 2 * u * e * ctrlY + e * e * ty;
      }
    }

    // 临时清空 flyingCoins 防止 effects.update 重复步进，推进其余粒子后恢复
    const savedCoins = this.effects.flyingCoins;
    this.effects.flyingCoins = [];
    this.effects.update(dt);
    this.effects.flyingCoins = savedCoins;
  }

  render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const shake = this.effects.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x * this.scaleX, shake.y * this.scaleY);
    ctx.scale(this.scaleX, this.scaleY);

    ctx.beginPath();
    ctx.rect(0, 0, STAGE.WIDTH, STAGE.HEIGHT);
    ctx.clip();

    // 单帧只计算一次所有存活鱼的轨迹坐标与分层排序（大厅模式自动展示 3D 神话鱼群巡游！）
    const activeItems = [];
    const fishPoses = new Map();
    if (this.inRoom) {
      for (const fish of this.fishes.values()) {
        const spec = FISH_BY_ID[fish.specId];
        if (!spec) continue;
        const pose = evaluateFishPose(fish, this.oceanTime);
        if (!pose.active) continue;
        activeItems.push({ fish, spec, pose });
        fishPoses.set(fish.uid, pose);
      }
    } else {
      for (const sf of this.lobbyShowcaseFishes) {
        const spec = FISH_BY_ID[sf.specId];
        if (!spec) continue;
        const span = STAGE.WIDTH + 460;
        const rawX = ((sf.baseX + this.swimClock * sf.speed) % span + span) % span;
        const x = sf.dir > 0 ? rawX - 230 : STAGE.WIDTH + 230 - rawX;
        const y = sf.baseY + Math.sin(this.swimClock * sf.waveFreq + sf.phase) * sf.waveAmp;
        const dy = Math.cos(this.swimClock * sf.waveFreq + sf.phase) * sf.waveAmp * sf.waveFreq;
        const heading = Math.atan2(dy, sf.speed * sf.dir);
        activeItems.push({ fish: sf, spec, pose: { x, y, heading, active: true } });
      }
    }
    activeItems.sort((a, b) => a.spec.multiplier - b.spec.multiplier);

    // 1. 4K 实景海床 + 实时 3D 视差巨柱、旋转能量法阵与远景深渊鱼群
    this.oceanRenderer.renderSeabed(ctx, this.mapIndex, this.tideWipe, {
      bossActive: Boolean(this.bossInfo),
      eventActive: Boolean(this.activeEvent),
      feverActive: this.comboCount >= 8 || Boolean(this.mySeat?.frenzyActive)
    });

    // 2. 鱼群真实 3D 海床悬浮阴影层
    this.fishRenderer.renderAllShadows(ctx, activeItems, this.oceanTime);

    // 3. 12种 3D 海洋生物逐帧动画层 + 经典捕获挣扎动画层
    this.fishRenderer.renderAllFishes(ctx, activeItems, this.oceanTime, this.swimClock, this.freezeTimer > 0);
    this._renderDyingFishes(ctx);

    // 4. 水面微尘气泡、鱼潮泡沫巨浪与冰冻冰晶层
    this.oceanRenderer.renderWaterSurfaceOverlay(ctx, this.freezeTimer, this.tideWipe);

    // 5. 全场渔网与 6 玩家等离子炮弹层（队友渔网柔和半透明，自己弹道 100% 清晰不眼花）
    for (const net of this.nets) {
      if (net.isMine === false) {
        ctx.save();
        ctx.globalAlpha = 0.56;
        net.render(ctx);
        ctx.restore();
      } else {
        net.render(ctx);
      }
    }
    this._renderAllBullets(ctx);

    // 6. 仅在房间内绘制 6 座重金属炮台与好友互动气泡（主大厅保持 100% 纯净 3D 鱼群海洋背景！）
    if (this.inRoom) {
      this.turretRenderer.renderAllSeats(ctx, {
        seats: this.seats,
        mySeatIndex: this.mySeatIndex,
        hostPlayerId: this.hostPlayerId,
        fishPoses,
        activeLasers: this.activeLasers,
        emotes: this.emotes
      });
    }

    // 7. 闪电链、爆炸冲击波、金币喷泉、奖金飘字与燃血战斗边缘气场
    this.effects.render(ctx);
    this.effects.renderCombatAura(ctx, {
      feverActive: this.comboCount >= 8,
      frenzyActive: Boolean(this.mySeat?.frenzyActive),
      bossActive: Boolean(this.bossInfo)
    });

    ctx.restore();
  }

  _renderDyingFishes(ctx) {
    for (const df of this.dyingFishes) {
      const spec = FISH_BY_ID[df.specId];
      const img = this.assets.get(`fish_${df.specId}`);
      if (!spec || !img) continue;

      const t = df.timer / df.duration;
      const wiggle = Math.sin(t * Math.PI * 10) * 0.34;
      const scale = t < 0.7 ? 1 + Math.sin(t * Math.PI) * 0.16 : 1.16 * (1 - (t - 0.7) / 0.3);
      const alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;

      const drawW = spec.length * 1.18;
      const drawH = img.width > 0 ? drawW * (img.height / img.width) : spec.width;

      ctx.save();
      ctx.translate(df.x, df.y);
      ctx.rotate(df.heading + wiggle);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, (0.45 + 0.35 * Math.sin(t * 36)) * alpha);
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
    }
  }

  _getBulletSprite(color, radius) {
    const key = `${color}_${Math.round(radius)}`;
    if (this.bulletSprites.has(key)) return this.bulletSprites.get(key);
    const pad = Math.ceil(radius * 2.8);
    const size = pad * 2;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const h = pad;

    const halo = ctx.createRadialGradient(h, h, 1, h, h, radius * 2.6);
    halo.addColorStop(0, '#ffffff');
    halo.addColorStop(0.38, color);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(h, h, radius * 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(h, h, radius * 1.6, radius * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(h + radius * 0.22, h, radius * 1.0, radius * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    this.bulletSprites.set(key, c);
    return c;
  }

  _renderAllBullets(ctx) {
    for (const b of this.bullets.values()) {
      const tier = CANNON_TIERS[b.tierIndex] || CANNON_TIERS[0];
      const color = b.frenzy ? '#fb923c' : tier.color;
      const sprite = this._getBulletSprite(color, b.radius);
      const half = sprite.width * 0.5;
      const isMine = b.seatIndex === this.mySeatIndex;

      // 简化为 2 点轻量尾迹，队友子弹半透明区分视觉层次
      const len = b.trail.length;
      if (len >= 2) {
        const pt = b.trail[len - 2];
        ctx.globalAlpha = isMine ? 0.3 : 0.16;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, b.radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = isMine ? 1 : 0.58;
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.drawImage(sprite, -half, -half);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  _pickFishAtStagePoint(sx, sy) {
    const candidates = [];
    for (const f of this.fishes.values()) {
      const pose = evaluateFishPose(f, this.oceanTime);
      if (!pose.active) continue;
      const spec = FISH_BY_ID[f.specId];
      if (fishIntersectsCircle(spec, pose, sx, sy, 22, this.oceanTime < f.puffUntil)) {
        candidates.push({ uid: f.uid, mult: spec.multiplier });
      }
    }
    candidates.sort((a, b) => b.mult - a.mult);
    return candidates[0]?.uid || null;
  }

  _buildLobbyShowcaseFishes() {
    const specs = [
      { specId: 'shenlong', baseX: 280, baseY: 320, speed: 62, dir: 1, waveAmp: 34, waveFreq: 0.7 },
      { specId: 'mermaid', baseX: 980, baseY: 220, speed: 54, dir: -1, waveAmp: 28, waveFreq: 0.9 },
      { specId: 'goldtoad', baseX: 640, baseY: 660, speed: 46, dir: 1, waveAmp: 22, waveFreq: 0.8 },
      { specId: 'manta', baseX: 1220, baseY: 540, speed: 58, dir: -1, waveAmp: 26, waveFreq: 0.75 },
      { specId: 'goldshark', baseX: 140, baseY: 580, speed: 70, dir: 1, waveAmp: 24, waveFreq: 0.85 },
      { specId: 'turtle', baseX: 520, baseY: 190, speed: 42, dir: 1, waveAmp: 16, waveFreq: 0.7 },
      { specId: 'angelfish', baseX: 860, baseY: 420, speed: 66, dir: -1, waveAmp: 20, waveFreq: 1.1 },
      { specId: 'clownfish', baseX: 380, baseY: 460, speed: 78, dir: 1, waveAmp: 18, waveFreq: 1.3 },
      { specId: 'clownfish', baseX: 430, baseY: 495, speed: 78, dir: 1, waveAmp: 18, waveFreq: 1.3 },
      { specId: 'sardine', baseX: 1120, baseY: 360, speed: 84, dir: -1, waveAmp: 16, waveFreq: 1.4 }
    ];
    return specs.map((s, idx) => ({
      ...s,
      uid: 9000 + idx,
      hitFlash: 0,
      puffUntil: 0,
      phase: idx * 1.1
    }));
  }

  _syncHud() {
    const my = this.mySeat;
    const tier = CANNON_TIERS[my?.tierIndex || 0];
    this.ui.onHudUpdate?.({
      inRoom: this.inRoom,
      roomCode: this.roomCode,
      roomName: this.roomName,
      lootMode: this.lootMode,
      isHost: this.isHost,
      mySeatName: SEAT_LAYOUTS[this.mySeatIndex]?.name || '1号位',
      coins: this.profile.data.coins,
      level: this.profile.data.level,
      xp: this.profile.data.xp,
      xpNeeded: this.profile.getXpNeeded(),
      tier,
      tierIndex: my?.tierIndex || 0,
      frenzyActive: Boolean(my?.frenzyActive),
      laserEnergy: my?.laserEnergy || 0,
      laserMax: GAME_RULES.LASER_MAX_ENERGY,
      laserArmed: this.laserArmed,
      laserFiring: this.activeLasers.has(this.mySeatIndex),
      autoFire: this.autoFire,
      skills: this.mySkills,
      waveCountdown: this.waveCountdown,
      comboCount: this.comboCount,
      bossInfo: this.bossInfo,
      activeEvent: this.activeEvent,
      fps: this.currentFps,
      reliefActive: this.reliefActive,
      reliefSec: this.reliefSec,
      seats: this.seats,
      hostPlayerId: this.hostPlayerId,
      muted: this.audio.muted
    });
  }
}
