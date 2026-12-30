import {
  STAGE,
  GAME_RULES,
  SEAT_LAYOUTS,
  CANNON_TIERS,
  SKILLS_CONFIG,
  QUICK_EMOTES
} from '../shared/constants.js';
import { FISH_CATALOG, FISH_BY_ID } from '../shared/fishCatalog.js';
import {
  clampSeatAngle,
  evaluateFishPose,
  computeFishHitCircles,
  fishIntersectsCircle,
  isPoseInsideStage,
  stepBulletPhysics
} from '../shared/pathMath.js';

const NORMAL_POOL = FISH_CATALOG.filter((f) => f.weight > 0);
const TOTAL_WEIGHT = NORMAL_POOL.reduce((s, f) => s + f.weight, 0);

export class GameRoom {
  constructor({
    roomCode,
    roomName,
    isPublic = true,
    lootMode = 'steal',
    arenaId = 'custom',
    recommendedRange = '10~1000炮',
    tag = '好友自建房',
    mapIndex = 0,
    isPermanent = false,
    profileStore
  }) {
    this.roomCode = roomCode;
    this.roomName = roomName || `${roomCode}号深海渔场`;
    this.isPublic = Boolean(isPublic);
    this.lootMode = lootMode === 'coop' ? 'coop' : 'steal'; // 'steal' | 'coop'
    this.arenaId = arenaId;
    this.recommendedRange = recommendedRange;
    this.tag = tag;
    this.isPermanent = Boolean(isPermanent);
    this.profileStore = profileStore;

    this.hostPlayerId = null;
    this.mapIndex = mapIndex === 1 ? 1 : 0;
    this.oceanTime = 0;
    this.freezeTimer = 0;
    this.freezeByName = '';

    this.nextFishUid = 1;
    this.nextGroupUid = 1;
    this.nextBulletUid = 1;
    this.fishes = new Map(); // uid -> fishRecord
    this.bullets = new Map(); // uid -> bulletRecord
    this.seats = Array(GAME_RULES.MAX_PLAYERS).fill(null); // seatIndex -> playerSession

    this.spawnTimer = 0;
    this.specialEventTimer = 7.0; // 每 11~14 秒刷出经典「一网打尽 / 大三元 / 大四喜」特色金盘鱼阵！
    this.randomEventTimer = 26.0; // 每 32~42 秒自动触发全房随机深海奇遇事件！
    this.activeEvent = null; // { type, title, desc, timer, duration, tickTimer }
    this.bossToggle = 0; // 轮流降临「东海黄金神龙 (300x)」与「黄金双髻鲨王 (250x)」
    this.waveCountdown = GAME_RULES.WAVE_INTERVAL;
    this.bossCountdown = 22; // 22 秒首只海龙王霸气降临，开局即高潮！
    this.formationIndex = 0;
    this.tideWipeTimer = 0;

    this.syncBroadcastAcc = 0;
    this.lastActivityAt = Date.now();

    this._seedInitialOcean();
  }

  get playerCount() {
    return this.seats.filter((s) => s && s.connected).length;
  }

  getSummary() {
    return {
      roomCode: this.roomCode,
      roomName: this.roomName,
      isPublic: this.isPublic,
      lootMode: this.lootMode,
      arenaId: this.arenaId,
      recommendedRange: this.recommendedRange,
      tag: this.tag,
      isPermanent: this.isPermanent,
      mapIndex: this.mapIndex,
      playerCount: this.playerCount,
      maxPlayers: GAME_RULES.MAX_PLAYERS
    };
  }

  addOrReconnectPlayer({ ws, playerId, nickname, clientCoins, clientLevel, clientXp, preferredSeat = null }) {
    this.lastActivityAt = Date.now();

    // 1. 检查该玩家是否已在房间内（刷新重连回原座位）
    let player = this.seats.find((s) => s && s.playerId === playerId);
    const profile = this.profileStore.getOrCreate(playerId, {
      nickname,
      coins: clientCoins,
      level: clientLevel,
      xp: clientXp
    });

    if (player) {
      if (player.ws && player.ws !== ws) {
        try {
          player.ws.close();
        } catch {}
      }
      player.ws = ws;
      player.connected = true;
      player.disconnectedAt = 0;
      player.nickname = profile.nickname;
    } else {
      // 2. 分配空座位（优先底部中心或指定空位）
      let seatIdx = -1;
      if (preferredSeat !== null && !this.seats[preferredSeat]) {
        seatIdx = preferredSeat;
      } else {
        const order = [0, 2, 1, 3, 5, 4];
        seatIdx = order.find((idx) => !this.seats[idx] || !this.seats[idx].connected) ?? -1;
      }

      if (seatIdx === -1) {
        return { error: '该房间 6 个炮位已满，请选择或创建其他房间' };
      }

      const layout = SEAT_LAYOUTS[seatIdx];
      player = {
        playerId,
        nickname: profile.nickname,
        seatIndex: seatIdx,
        ws,
        connected: true,
        disconnectedAt: 0,
        tierIndex: 0,
        angle: layout.defaultAngle,
        fireCooldown: 0,
        laserEnergy: 40,
        laserArmed: false,
        activeLaserTimer: 0,
        activeLaserTick: 0,
        activeLaserAngle: layout.defaultAngle,
        lockedFishUid: null,
        skills: {
          freeze: { activeTimer: 0, cdTimer: 0 },
          lock: { activeTimer: 0, cdTimer: 0 },
          frenzy: { activeTimer: 0, cdTimer: 0 }
        },
        reliefTimer: 0,
        reliefActive: false,
        comboCount: 0,
        comboTimer: 0,
        sessionWon: 0,
        bigCatches: 0
      };
      this.seats[seatIdx] = player;
    }

    if (!this.hostPlayerId || !this.seats.some((s) => s && s.connected && s.playerId === this.hostPlayerId)) {
      this.hostPlayerId = player.playerId;
    }

    this._send(ws, {
      type: 'room_joined',
      roomCode: this.roomCode,
      roomName: this.roomName,
      lootMode: this.lootMode,
      hostPlayerId: this.hostPlayerId,
      mySeatIndex: player.seatIndex,
      myPlayerId: player.playerId,
      mapIndex: this.mapIndex,
      oceanTime: this.oceanTime,
      freezeTimer: this.freezeTimer,
      waveCountdown: this.waveCountdown,
      activeEvent: this._serializeEvent(),
      seats: this._serializeSeats(),
      fishes: Array.from(this.fishes.values()).map((f) => this._serializeFish(f)),
      bullets: Array.from(this.bullets.values())
    });

    this.broadcast({
      type: 'seats_update',
      hostPlayerId: this.hostPlayerId,
      lootMode: this.lootMode,
      seats: this._serializeSeats(),
      toast: `👋 ${player.nickname} 坐上了 ${SEAT_LAYOUTS[player.seatIndex].name}`
    });

    return { player };
  }

  handleDisconnect(playerId, ws) {
    const player = this.seats.find((s) => s && s.playerId === playerId);
    if (!player || player.ws !== ws) return;

    player.connected = false;
    player.disconnectedAt = Date.now();
    player.ws = null;

    // 若房主断线，自动顺延房主权限给在场其他好友
    if (this.hostPlayerId === playerId) {
      const nextHost = this.seats.find((s) => s && s.connected);
      this.hostPlayerId = nextHost ? nextHost.playerId : null;
    }

    this.broadcast({
      type: 'seats_update',
      hostPlayerId: this.hostPlayerId,
      lootMode: this.lootMode,
      seats: this._serializeSeats()
    });
  }

  removePlayerCompletely(playerId) {
    const idx = this.seats.findIndex((s) => s && s.playerId === playerId);
    if (idx !== -1) {
      const leaver = this.seats[idx];
      this.seats[idx] = null;
      if (this.hostPlayerId === playerId) {
        const nextHost = this.seats.find((s) => s && s.connected);
        this.hostPlayerId = nextHost ? nextHost.playerId : null;
      }
      this.broadcast({
        type: 'seats_update',
        hostPlayerId: this.hostPlayerId,
        lootMode: this.lootMode,
        seats: this._serializeSeats(),
        toast: `${leaver.nickname} 离开了房间`
      });
    }
  }

  handleMessage(playerId, msg) {
    const player = this.seats.find((s) => s && s.playerId === playerId && s.connected);
    if (!player) return;
    this.lastActivityAt = Date.now();

    switch (msg.type) {
      case 'aim': {
        if (typeof msg.angle === 'number' && Number.isFinite(msg.angle) && !player.activeLaserTimer) {
          player.angle = clampSeatAngle(player.seatIndex, msg.angle);
          this.broadcastExcept(playerId, {
            type: 'player_aim',
            seatIndex: player.seatIndex,
            angle: player.angle
          });
        }
        break;
      }

      case 'set_tier': {
        const idx = Number(msg.tierIndex);
        if (Number.isInteger(idx) && idx >= 0 && idx < CANNON_TIERS.length) {
          player.tierIndex = idx;
          this.broadcast({
            type: 'player_tier',
            seatIndex: player.seatIndex,
            tierIndex: idx
          });
        }
        break;
      }

      case 'switch_seat': {
        const targetSeat = Number(msg.seatIndex);
        if (
          Number.isInteger(targetSeat) &&
          targetSeat >= 0 &&
          targetSeat < GAME_RULES.MAX_PLAYERS &&
          (!this.seats[targetSeat] || !this.seats[targetSeat].connected)
        ) {
          const oldSeat = player.seatIndex;
          this.seats[oldSeat] = null;
          player.seatIndex = targetSeat;
          player.angle = SEAT_LAYOUTS[targetSeat].defaultAngle;
          this.seats[targetSeat] = player;

          this._send(player.ws, {
            type: 'seat_switched',
            mySeatIndex: targetSeat
          });
          this.broadcast({
            type: 'seats_update',
            hostPlayerId: this.hostPlayerId,
            lootMode: this.lootMode,
            seats: this._serializeSeats()
          });
        }
        break;
      }

      case 'fire': {
        if (typeof msg.angle === 'number' && Number.isFinite(msg.angle)) {
          player.angle = clampSeatAngle(player.seatIndex, msg.angle);
        }
        if (msg.lockedFishUid) {
          player.lockedFishUid = Number(msg.lockedFishUid) || null;
        }
        this._handlePlayerFire(player);
        break;
      }

      case 'fire_laser': {
        if (typeof msg.angle === 'number' && Number.isFinite(msg.angle)) {
          player.angle = clampSeatAngle(player.seatIndex, msg.angle);
        }
        this._handlePlayerLaser(player);
        break;
      }

      case 'skill': {
        this._handlePlayerSkill(player, msg.skillId, msg.targetFishUid);
        break;
      }

      case 'lock_target': {
        const uid = Number(msg.fishUid);
        if (player.skills.lock.activeTimer > 0 && this.fishes.has(uid)) {
          player.lockedFishUid = uid;
          this.broadcast({
            type: 'player_lock',
            seatIndex: player.seatIndex,
            lockedFishUid: uid
          });
        }
        break;
      }

      case 'set_loot_mode': {
        // 房间内任何时期可实时切换「街机抢鱼模式」与「合作分红模式」开关
        if (this.hostPlayerId && this.hostPlayerId !== player.playerId) {
          this._send(player.ws, {
            type: 'toast',
            text: '仅房主可切换房间奖励分配开关'
          });
          return;
        }
        const nextMode = msg.lootMode === 'coop' ? 'coop' : 'steal';
        this.lootMode = nextMode;
        const label = nextMode === 'coop' ? '🤝 合作分红模式 (最后一击70% + 助攻30%)' : '🔥 街机抢鱼模式 (最后一击独吞彩金)';
        this.broadcast({
          type: 'loot_mode_changed',
          lootMode: this.lootMode,
          toast: `⚙️ 房主已切换为：${label}`
        });
        break;
      }

      case 'summon_tide': {
        this._triggerFishTide(player.nickname);
        break;
      }

      case 'summon_boss': {
        this._triggerBoss(player.nickname);
        break;
      }

      case 'trigger_random_event': {
        this._triggerRandomOceanEvent(player.nickname);
        break;
      }

      case 'emote': {
        const text = String(msg.text || '').trim().slice(0, 28);
        if (text && (QUICK_EMOTES.includes(text) || text.length > 0)) {
          this.broadcast({
            type: 'player_emote',
            seatIndex: player.seatIndex,
            nickname: player.nickname,
            text
          });
        }
        break;
      }
    }
  }

  update(dt) {
    // 清理断线超过 90 秒的占位
    const now = Date.now();
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      if (s && !s.connected && now - s.disconnectedAt > 90_000) {
        this.seats[i] = null;
      }
    }

    // 1. 海洋冰冻与权威时钟推进
    if (this.freezeTimer > 0) {
      this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    } else {
      this.oceanTime += dt;
    }

    // 2. 鱼潮海浪冲刷切换地图
    if (this.tideWipeTimer > 0) {
      this.tideWipeTimer -= dt;
      if (this.tideWipeTimer <= 0) {
        this.tideWipeTimer = 0;
        this.fishes.clear();
        this.mapIndex = (this.mapIndex + 1) % 2;
        this._spawnTideFormation();
      }
    } else {
      // 周期鱼潮与海龙王 BOSS
      this.waveCountdown -= dt;
      if (this.waveCountdown <= 0) {
        this._triggerFishTide();
      }

      const hasBoss = Array.from(this.fishes.values()).some(
        (f) => f.specId === 'dragonboss' || f.specId === 'shenlong'
      );
      if (!hasBoss) {
        this.bossCountdown -= dt;
        if (this.bossCountdown <= 0) {
          this._triggerBoss();
        }
      }

      // 全房随机深海奇遇事件推进与调度
      if (this.activeEvent) {
        this.activeEvent.timer -= dt;
        if (this.activeEvent.type === 'thunder_storm') {
          this.activeEvent.tickTimer -= dt;
          if (this.activeEvent.tickTimer <= 0) {
            this.activeEvent.tickTimer = 2.1;
            this._executeThunderStormStrike();
          }
        }
        if (this.activeEvent.timer <= 0) {
          const endedTitle = this.activeEvent.title;
          this.activeEvent = null;
          this.broadcast({
            type: 'random_event_ended',
            toast: `深海奇遇「${endedTitle}」已圆满结束`
          });
        }
      } else {
        this.randomEventTimer -= dt;
        if (this.randomEventTimer <= 0) {
          this.randomEventTimer = 32 + Math.random() * 12;
          this._triggerRandomOceanEvent();
        }
      }

      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.fishes.size < GAME_RULES.MAX_FISH_NORMAL) {
        this._spawnRandomGroup(false);
        this.spawnTimer = this.fishes.size < 28 ? 0.24 : 0.62;
      }

      // 周期刷出《捕鱼达人》经典招牌特色鱼：一网打尽 / 大三元 / 大四喜
      this.specialEventTimer -= dt;
      if (this.specialEventTimer <= 0) {
        this.specialEventTimer = 11.5 + Math.random() * 4.5;
        this._spawnClassicSpecialFormation();
      }
    }

    // 3. 移除自然游出屏幕过期的鱼
    for (const [uid, fish] of this.fishes.entries()) {
      const pose = evaluateFishPose(fish, this.oceanTime);
      if (pose.expired) {
        this.fishes.delete(uid);
      }
    }

    // 4. 更新全部 6 个玩家技能 CD、连杀狂热、激光持续判定与破产救济金
    for (const player of this.seats) {
      if (!player) continue;
      if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);
      if (player.comboTimer > 0) {
        player.comboTimer = Math.max(0, player.comboTimer - dt);
        if (player.comboTimer === 0) player.comboCount = 0;
      }

      for (const k of ['freeze', 'lock', 'frenzy']) {
        const sk = player.skills[k];
        if (sk.activeTimer > 0) sk.activeTimer = Math.max(0, sk.activeTimer - dt);
        if (sk.cdTimer > 0) sk.cdTimer = Math.max(0, sk.cdTimer - dt);
      }

      if (player.skills.lock.activeTimer <= 0) {
        player.lockedFishUid = null;
      } else if (!player.lockedFishUid || !this.fishes.has(player.lockedFishUid)) {
        player.lockedFishUid = this._pickHighestValueOnScreenFishUid();
      }

      // 毁灭激光持续贯穿伤害
      if (player.activeLaserTimer > 0) {
        player.activeLaserTimer = Math.max(0, player.activeLaserTimer - dt);
        player.activeLaserTick -= dt;
        if (player.activeLaserTick <= 0) {
          player.activeLaserTick = 0.14;
          this._resolveLaserTick(player);
        }
      }

      // 历史金币不足最低炮倍时的救济金自动补发
      const profile = this.profileStore.get(player.playerId);
      if (profile && player.connected) {
        const activePlayerBullets = Array.from(this.bullets.values()).some(
          (b) => b.seatIndex === player.seatIndex
        );
        const minCost = CANNON_TIERS[0].cost;
        if (profile.coins < minCost && !activePlayerBullets && player.activeLaserTimer <= 0) {
          if (!player.reliefActive) {
            player.reliefActive = true;
            player.reliefTimer = GAME_RULES.RELIEF_DELAY;
          } else {
            player.reliefTimer -= dt;
            if (player.reliefTimer <= 0) {
              player.reliefActive = false;
              this.profileStore.addCoins(player.playerId, GAME_RULES.RELIEF_COINS);
              this.broadcast({
                type: 'relief_granted',
                seatIndex: player.seatIndex,
                nickname: player.nickname,
                coins: profile.coins,
                added: GAME_RULES.RELIEF_COINS
              });
            }
          }
        } else {
          player.reliefActive = false;
        }
      }
    }

    // 5. 推进全场子弹物理反弹与命中展网判定
    for (const [bUid, bullet] of this.bullets.entries()) {
      let lockPose = null;
      if (bullet.lockedFishUid) {
        const lf = this.fishes.get(bullet.lockedFishUid);
        if (lf) {
          lockPose = evaluateFishPose(lf, this.oceanTime);
        } else {
          bullet.lockedFishUid = null;
        }
      }

      stepBulletPhysics(bullet, dt, lockPose);
      if (!bullet.alive) {
        this.bullets.delete(bUid);
        continue;
      }

      // 检测命中鱼类
      let hitFish = null;
      if (bullet.lockedFishUid && this.fishes.has(bullet.lockedFishUid)) {
        const lf = this.fishes.get(bullet.lockedFishUid);
        const pose = evaluateFishPose(lf, this.oceanTime);
        const spec = FISH_BY_ID[lf.specId];
        if (fishIntersectsCircle(spec, pose, bullet.x, bullet.y, bullet.radius + 6, this.oceanTime < lf.puffUntil)) {
          hitFish = lf;
        }
      } else {
        for (const f of this.fishes.values()) {
          const pose = evaluateFishPose(f, this.oceanTime);
          if (!pose.active) continue;
          const spec = FISH_BY_ID[f.specId];
          if (fishIntersectsCircle(spec, pose, bullet.x, bullet.y, bullet.radius, this.oceanTime < f.puffUntil)) {
            hitFish = f;
            break;
          }
        }
      }

      if (hitFish) {
        this.bullets.delete(bUid);
        const owner = this.seats[bullet.seatIndex];
        const tier = CANNON_TIERS[bullet.tierIndex] || CANNON_TIERS[0];

        this.broadcast({
          type: 'net_explode',
          bulletUid: bUid,
          seatIndex: bullet.seatIndex,
          x: Math.round(bullet.x),
          y: Math.round(bullet.y),
          tierIndex: bullet.tierIndex
        });

        if (owner) {
          this._resolveNetCapture(owner, bullet.x, bullet.y, tier);
        }
      }
    }

    // 6. 定期轻量时钟、BOSS 破甲进度与玩家状态心跳对齐 (每 0.2s)
    this.syncBroadcastAcc += dt;
    if (this.syncBroadcastAcc >= 0.2) {
      this.syncBroadcastAcc = 0;
      let bossInfo = null;
      for (const f of this.fishes.values()) {
        if (f.specId === 'dragonboss' || f.specId === 'shenlong') {
          const spec = FISH_BY_ID[f.specId];
          bossInfo = {
            uid: f.uid,
            specId: f.specId,
            name: spec.name,
            multiplier: spec.multiplier,
            armorBreak: Number(Math.min(1, f.damageBoost / 1.65).toFixed(2))
          };
          break;
        }
      }
      this.broadcast({
        type: 'room_tick',
        oceanTime: Number(this.oceanTime.toFixed(3)),
        freezeTimer: Number(this.freezeTimer.toFixed(2)),
        waveCountdown: Math.max(0, Math.ceil(this.waveCountdown)),
        bossInfo,
        activeEvent: this._serializeEvent(),
        seats: this._serializeSeatsCompact()
      });
    }
  }

  _handlePlayerFire(player) {
    if (player.fireCooldown > 0 || player.activeLaserTimer > 0) return;

    let playerBullets = 0;
    for (const b of this.bullets.values()) {
      if (b.seatIndex === player.seatIndex) playerBullets++;
    }
    if (playerBullets >= GAME_RULES.MAX_BULLETS_PER_PLAYER) return;

    const profile = this.profileStore.get(player.playerId);
    if (!profile) return;

    // 若金币不足当前炮倍，自动降档
    let tier = CANNON_TIERS[player.tierIndex];
    if (profile.coins < tier.cost) {
      let found = -1;
      for (let i = player.tierIndex - 1; i >= 0; i--) {
        if (profile.coins >= CANNON_TIERS[i].cost) {
          found = i;
          break;
        }
      }
      if (found === -1) return;
      player.tierIndex = found;
      tier = CANNON_TIERS[found];
    }

    const frenzy = player.skills.frenzy.activeTimer > 0;
    const seatLayout = SEAT_LAYOUTS[player.seatIndex];
    const barrelLen = 66;
    const cos = Math.cos(player.angle);
    const sin = Math.sin(player.angle);
    const perpX = -sin;
    const perpY = cos;

    // 烈焰千炮齐射逻辑：高倍炮自带双发/三发齐射，狂暴状态直接升级为 3 发扇形弹幕洪流！
    const shotCount = frenzy ? Math.max(3, tier.shotsPerFire + 1) : tier.shotsPerFire;
    const muzzles = [];
    for (let i = 0; i < shotCount; i++) {
      const offsetNorm = shotCount === 1 ? 0 : (i / (shotCount - 1) - 0.5) * 2; // -1 .. +1
      const spreadPx = offsetNorm * (shotCount >= 3 ? 18 : 13);
      const spreadAng = offsetNorm * (frenzy ? 0.065 : 0.032);
      muzzles.push({
        x: seatLayout.x + cos * barrelLen + perpX * spreadPx,
        y: seatLayout.y + sin * barrelLen + perpY * spreadPx,
        angle: player.angle + spreadAng
      });
    }

    const spawned = [];
    for (const m of muzzles) {
      if (profile.coins < tier.cost) break;
      this.profileStore.spendCoins(player.playerId, tier.cost);
      const speed = tier.bulletSpeed * (player.lockedFishUid ? 1.25 : 1.0);
      const b = {
        uid: this.nextBulletUid++,
        seatIndex: player.seatIndex,
        tierIndex: player.tierIndex,
        x: m.x,
        y: m.y,
        vx: Math.cos(m.angle) * speed,
        vy: Math.sin(m.angle) * speed,
        speed,
        radius: tier.bulletRadius,
        lockedFishUid: player.skills.lock.activeTimer > 0 ? player.lockedFishUid : null,
        frenzy,
        bounces: 0,
        alive: true
      };
      this.bullets.set(b.uid, b);
      spawned.push(b);
    }

    if (spawned.length > 0) {
      player.fireCooldown = tier.fireInterval * (frenzy ? 0.55 : 1.0);
      const energyGain = (1.8 + Math.log2(tier.cost + 1) * 0.42) * (spawned.length > 1 ? 1.25 : 1);
      player.laserEnergy = Math.min(GAME_RULES.LASER_MAX_ENERGY, player.laserEnergy + energyGain);

      this.broadcast({
        type: 'bullets_fired',
        seatIndex: player.seatIndex,
        tierIndex: player.tierIndex,
        angle: player.angle,
        coins: profile.coins,
        laserEnergy: Math.floor(player.laserEnergy),
        bullets: spawned
      });
    }
  }

  _handlePlayerLaser(player) {
    if (player.laserEnergy < GAME_RULES.LASER_MAX_ENERGY || player.activeLaserTimer > 0) return;
    player.laserEnergy = 0;
    player.activeLaserTimer = GAME_RULES.LASER_DURATION;
    player.activeLaserTick = 0.02;
    player.activeLaserAngle = player.angle;

    this.broadcast({
      type: 'laser_fired',
      seatIndex: player.seatIndex,
      nickname: player.nickname,
      angle: player.angle,
      duration: GAME_RULES.LASER_DURATION
    });
  }

  _handlePlayerSkill(player, skillId, targetFishUid) {
    const cfg = SKILLS_CONFIG[skillId];
    const sk = player.skills[skillId];
    if (!cfg || !sk || sk.cdTimer > 0) return;

    sk.activeTimer = cfg.duration;
    sk.cdTimer = cfg.cooldown;

    if (skillId === 'freeze') {
      this.freezeTimer = Math.max(this.freezeTimer, cfg.duration);
      this.freezeByName = player.nickname;
    } else if (skillId === 'lock') {
      const uid = Number(targetFishUid);
      player.lockedFishUid =
        uid && this.fishes.has(uid) ? uid : this._pickHighestValueOnScreenFishUid();
    }

    this.broadcast({
      type: 'skill_activated',
      seatIndex: player.seatIndex,
      nickname: player.nickname,
      skillId,
      duration: cfg.duration,
      cooldown: cfg.cooldown,
      freezeTimer: this.freezeTimer,
      lockedFishUid: player.lockedFishUid
    });
  }

  _resolveNetCapture(player, netX, netY, tier) {
    const hitList = [];
    for (const fish of this.fishes.values()) {
      const pose = evaluateFishPose(fish, this.oceanTime);
      if (!pose.active) continue;
      const spec = FISH_BY_ID[fish.specId];
      if (fishIntersectsCircle(spec, pose, netX, netY, tier.netRadius, this.oceanTime < fish.puffUntil)) {
        hitList.push({ fish, spec, pose });
      }
    }

    if (hitList.length === 0) return;
    hitList.sort((a, b) => Math.hypot(a.pose.x - netX, a.pose.y - netY) - Math.hypot(b.pose.x - netX, b.pose.y - netY));

    const capturedEvents = [];
    const hitFishUids = [];

    hitList.forEach(({ fish, spec, pose }, idx) => {
      if (!this.fishes.has(fish.uid)) return;
      this._applyFishHit(fish, spec, player.playerId, tier.cost);
      hitFishUids.push({ uid: fish.uid, puffUntil: fish.puffUntil });

      const aoeFactor = idx === 0 ? 1.0 : 0.9;
      const feverBonus = player.comboCount >= 8 ? 1.18 : 1.0;
      const rainBonus = this.activeEvent?.type === 'gold_rain' ? 1.28 : 1.0;
      const prob = Math.min(
        0.95,
        spec.baseRate * tier.rateBonus * feverBonus * rainBonus * (1 + fish.damageBoost) * aoeFactor
      );
      if (Math.random() < prob) {
        this._executeFishCapture(fish, spec, pose, player, tier.cost, capturedEvents, '');
      }
    });

    if (hitFishUids.length > 0 && capturedEvents.length === 0) {
      this.broadcast({
        type: 'fishes_hit',
        fishes: hitFishUids
      });
    }

    if (capturedEvents.length > 0) {
      this._broadcastCaptures(player, capturedEvents);
    }
  }

  _resolveLaserTick(player) {
    const seat = SEAT_LAYOUTS[player.seatIndex];
    const dirX = Math.cos(player.activeLaserAngle);
    const dirY = Math.sin(player.activeLaserAngle);
    const halfBeam = GAME_RULES.LASER_WIDTH * 0.55;
    const tier = CANNON_TIERS[player.tierIndex] || CANNON_TIERS[0];

    const capturedEvents = [];
    for (const fish of Array.from(this.fishes.values())) {
      if (!this.fishes.has(fish.uid)) continue;
      const pose = evaluateFishPose(fish, this.oceanTime);
      if (!pose.active) continue;
      const spec = FISH_BY_ID[fish.specId];
      const circles = computeFishHitCircles(spec, pose, this.oceanTime < fish.puffUntil);

      let hit = false;
      for (const c of circles) {
        const vx = c.x - seat.x;
        const vy = c.y - seat.y;
        if (vx * dirX + vy * dirY < 16) continue;
        if (Math.abs(vx * dirY - vy * dirX) <= halfBeam + c.r) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;

      this._applyFishHit(fish, spec, player.playerId, tier.cost * 2);
      const prob = Math.min(0.95, spec.baseRate * 2.5 * (1 + fish.damageBoost));
      if (Math.random() < prob) {
        this._executeFishCapture(fish, spec, pose, player, tier.cost, capturedEvents, '⚡激光贯穿');
      }
    }

    if (capturedEvents.length > 0) {
      this._broadcastCaptures(player, capturedEvents);
    }
  }

  _applyFishHit(fish, spec, playerId, costWeight) {
    const step = Math.min(0.18, 0.036 + (costWeight / (spec.multiplier * 12)) * 0.085);
    fish.damageBoost = Math.min(1.65, fish.damageBoost + step);
    fish.damageByPlayer[playerId] = (fish.damageByPlayer[playerId] || 0) + costWeight;
    if (spec.special === 'puffer') {
      fish.puffUntil = this.oceanTime + 2.8;
    }
  }

  _executeFishCapture(fish, spec, pose, killerPlayer, cannonCost, capturedEvents, tag, lightningFrom = null) {
    if (!this.fishes.has(fish.uid)) return;
    this.fishes.delete(fish.uid);

    killerPlayer.comboCount += 1;
    killerPlayer.comboTimer = 3.8;

    // 街机暴击翻倍机制（聚宝黄金蟾自带超高暴击率！）+ 随机事件「全场双倍狂欢」加成！
    let critMult = 1;
    if (spec.special === 'goldtoad') {
      const r = Math.random();
      if (r < 0.25) critMult = 3;
      else if (r < 0.65) critMult = 2;
    } else if (spec.multiplier >= 8) {
      const r = Math.random();
      if (r < 0.07) critMult = 3;
      else if (r < 0.25) critMult = 2;
    }
    const eventMult = this.activeEvent?.type === 'double_payout' ? 2 : 1;

    const totalGold = cannonCost * spec.multiplier * critMult * eventMult;
    const payouts = this._distributePayout(fish, spec, totalGold, killerPlayer);

    if (!lightningFrom) {
      killerPlayer.laserEnergy = Math.min(
        GAME_RULES.LASER_MAX_ENERGY,
        killerPlayer.laserEnergy + Math.min(7, 1.2 + spec.multiplier * 0.08)
      );
    }

    // 美人鱼专属海洋祝福：清空击杀者全部技能冷却 + 额外充能 45% 激光！
    if (spec.special === 'mermaid') {
      killerPlayer.skills.freeze.cdTimer = 0;
      killerPlayer.skills.lock.cdTimer = 0;
      killerPlayer.skills.frenzy.cdTimer = 0;
      killerPlayer.laserEnergy = Math.min(GAME_RULES.LASER_MAX_ENERGY, killerPlayer.laserEnergy + 45);
      this.broadcast({
        type: 'toast',
        text: `美人鱼祝福！${killerPlayer.nickname} 全部技能冷却清空 + 激光充能 +45%！`
      });
    }

    const finalTag =
      spec.special === 'mermaid'
        ? '海洋祝福!'
        : eventMult === 2 && critMult >= 2
          ? `双倍暴击x${critMult * 2}!`
          : eventMult === 2
            ? '双倍狂欢x2!'
            : critMult >= 3
              ? '超级暴击x3!'
              : critMult === 2
                ? '暴击x2!'
                : tag;

    capturedEvents.push({
      fishUid: fish.uid,
      specId: spec.id,
      fishName: spec.name,
      multiplier: spec.multiplier,
      critMult,
      special: spec.special,
      specialTag: fish.specialTag || null,
      x: Math.round(pose.x),
      y: Math.round(pose.y),
      totalGold,
      tag: finalTag,
      lightningFrom,
      payouts
    });

    // 经典《捕鱼达人》招牌 1：「一网打尽」—— 全屏同种鱼闪电连线全部秒杀收割！
    if (fish.specialTag === 'net_all' && !lightningFrom) {
      let prevPt = { x: Math.round(pose.x), y: Math.round(pose.y) };
      for (const other of Array.from(this.fishes.values())) {
        if (other.specId !== fish.specId) continue;
        const oPose = evaluateFishPose(other, this.oceanTime);
        if (!isPoseInsideStage(oPose)) continue;
        const oSpec = FISH_BY_ID[other.specId];
        this._executeFishCapture(other, oSpec, oPose, killerPlayer, cannonCost, capturedEvents, '🌟一网打尽!', prevPt);
        prevPt = { x: Math.round(oPose.x), y: Math.round(oPose.y) };
      }
    }

    // 经典《捕鱼达人》招牌 2：「大三元 / 大四喜」连体金盘阵 —— 击破其一，整组连环爆金！
    if ((fish.specialTag === 'san_yuan' || fish.specialTag === 'si_xi') && fish.groupUid && !lightningFrom) {
      const label = fish.specialTag === 'si_xi' ? '🎊大四喜!' : '🎊大三元!';
      let prevPt = { x: Math.round(pose.x), y: Math.round(pose.y) };
      for (const other of Array.from(this.fishes.values())) {
        if (other.groupUid !== fish.groupUid) continue;
        const oPose = evaluateFishPose(other, this.oceanTime);
        if (!oPose.active) continue;
        const oSpec = FISH_BY_ID[other.specId];
        this._executeFishCapture(other, oSpec, oPose, killerPlayer, cannonCost, capturedEvents, label, prevPt);
        prevPt = { x: Math.round(oPose.x), y: Math.round(oPose.y) };
      }
    }

    // 连锁闪电水母：高压连锁最多 7 条！
    if (spec.special === 'lightning') {
      const candidates = [];
      for (const other of this.fishes.values()) {
        const oPose = evaluateFishPose(other, this.oceanTime);
        if (isPoseInsideStage(oPose)) {
          candidates.push({ other, oSpec: FISH_BY_ID[other.specId], oPose });
        }
      }
      candidates.sort(
        (a, b) =>
          Math.hypot(a.oPose.x - pose.x, a.oPose.y - pose.y) -
          Math.hypot(b.oPose.x - pose.x, b.oPose.y - pose.y)
      );

      let chained = 0;
      let prevPt = { x: Math.round(pose.x), y: Math.round(pose.y) };
      for (const { other, oSpec, oPose } of candidates) {
        if (chained >= 7) break;
        if (oSpec.multiplier <= 30 || Math.random() < oSpec.baseRate * 5.0) {
          this._executeFishCapture(other, oSpec, oPose, killerPlayer, cannonCost, capturedEvents, '⚡高压连锁', prevPt);
          prevPt = { x: Math.round(oPose.x), y: Math.round(oPose.y) };
          chained++;
        } else {
          this._applyFishHit(other, oSpec, killerPlayer.playerId, cannonCost * 5);
        }
      }
    }

    // 深海重甲炸弹石斑 / 幽冥深海巨章旋涡：巨型范围爆破或黑洞卷灭！
    if (spec.special === 'bomb' || spec.special === 'vortex') {
      const blastR = spec.special === 'vortex' ? 370 : 340;
      const blastTag = spec.special === 'vortex' ? '深海旋涡' : '深海核爆';
      for (const other of Array.from(this.fishes.values())) {
        const oPose = evaluateFishPose(other, this.oceanTime);
        if (!oPose.active) continue;
        const oSpec = FISH_BY_ID[other.specId];
        if (!fishIntersectsCircle(oSpec, oPose, pose.x, pose.y, blastR)) continue;

        if (oSpec.multiplier <= 28 || Math.random() < Math.min(0.88, oSpec.baseRate * 4.8)) {
          this._executeFishCapture(other, oSpec, oPose, killerPlayer, cannonCost, capturedEvents, blastTag);
        } else {
          this._applyFishHit(other, oSpec, killerPlayer.playerId, cannonCost * 6);
        }
      }
    }
  }

  /**
   * 支持「🔥 街机抢鱼模式 (steal)」与「🤝 合作分红模式 (coop)」双模式奖金结算
   */
  _distributePayout(fish, spec, totalGold, killerPlayer) {
    const payouts = [];

    // 查找同桌仍在线的助攻好友
    const assistEntries = [];
    let assistDamageSum = 0;
    if (this.lootMode === 'coop' && spec.multiplier >= 25) {
      for (const [pid, dmg] of Object.entries(fish.damageByPlayer)) {
        if (pid === killerPlayer.playerId || dmg <= 0) continue;
        const seatPlayer = this.seats.find((s) => s && s.connected && s.playerId === pid);
        if (seatPlayer) {
          assistEntries.push({ seatPlayer, dmg });
          assistDamageSum += dmg;
        }
      }
    }

    if (assistEntries.length === 0) {
      // 独吞模式或单人击杀
      const res = this.profileStore.recordCapture(killerPlayer.playerId, spec.id, totalGold, spec.xp);
      killerPlayer.sessionWon += totalGold;
      if (spec.multiplier >= 30) killerPlayer.bigCatches += 1;
      payouts.push({
        seatIndex: killerPlayer.seatIndex,
        playerId: killerPlayer.playerId,
        nickname: killerPlayer.nickname,
        gold: totalGold,
        role: 'killer',
        coins: res.coins,
        level: res.level,
        xp: res.xp,
        leveledUp: res.leveledUp,
        bonusCoins: res.bonusCoins
      });
    } else {
      // 合作分红模式：最后一击拿 70%，其余助攻好友按伤害占比瓜分 30%
      const killerGold = Math.round(totalGold * GAME_RULES.COOP_KILLER_SHARE);
      let remaining = totalGold - killerGold;

      const kRes = this.profileStore.recordCapture(killerPlayer.playerId, spec.id, killerGold, spec.xp);
      killerPlayer.sessionWon += killerGold;
      if (spec.multiplier >= 30) killerPlayer.bigCatches += 1;
      payouts.push({
        seatIndex: killerPlayer.seatIndex,
        playerId: killerPlayer.playerId,
        nickname: killerPlayer.nickname,
        gold: killerGold,
        role: 'killer',
        coins: kRes.coins,
        level: kRes.level,
        xp: kRes.xp,
        leveledUp: kRes.leveledUp,
        bonusCoins: kRes.bonusCoins
      });

      assistEntries.forEach(({ seatPlayer, dmg }, idx) => {
        const shareGold =
          idx === assistEntries.length - 1
            ? Math.max(1, remaining)
            : Math.max(1, Math.round((totalGold * GAME_RULES.COOP_ASSIST_SHARE * dmg) / assistDamageSum));
        remaining = Math.max(0, remaining - shareGold);

        const aRes = this.profileStore.addCoins(seatPlayer.playerId, shareGold);
        seatPlayer.sessionWon += shareGold;
        payouts.push({
          seatIndex: seatPlayer.seatIndex,
          playerId: seatPlayer.playerId,
          nickname: seatPlayer.nickname,
          gold: shareGold,
          role: 'assist',
          coins: aRes.coins,
          level: aRes.level,
          xp: aRes.xp,
          leveledUp: false,
          bonusCoins: 0
        });
      });
    }

    return payouts;
  }

  _broadcastCaptures(killerPlayer, capturedEvents) {
    this.broadcast({
      type: 'fishes_captured',
      killerSeat: killerPlayer.seatIndex,
      killerName: killerPlayer.nickname,
      lootMode: this.lootMode,
      laserEnergy: Math.floor(killerPlayer.laserEnergy),
      captures: capturedEvents
    });
  }

  _pickHighestValueOnScreenFishUid() {
    let bestUid = null;
    let bestMult = -1;
    for (const f of this.fishes.values()) {
      const pose = evaluateFishPose(f, this.oceanTime);
      if (!isPoseInsideStage(pose)) continue;
      const spec = FISH_BY_ID[f.specId];
      if (spec.multiplier > bestMult) {
        bestMult = spec.multiplier;
        bestUid = f.uid;
      }
    }
    return bestUid;
  }

  _seedInitialOcean() {
    for (let i = 0; i < 24; i++) {
      this._spawnRandomGroup(true);
    }
    this._spawnClassicSpecialFormation();
  }

  _pickWeightedSpec() {
    let r = Math.random() * TOTAL_WEIGHT;
    for (const spec of NORMAL_POOL) {
      r -= spec.weight;
      if (r <= 0) return spec;
    }
    return NORMAL_POOL[0];
  }

  _registerFish(desc) {
    const record = {
      ...desc,
      uid: this.nextFishUid++,
      specialTag: desc.specialTag || null,
      groupUid: desc.groupUid || null,
      damageBoost: 0,
      damageByPlayer: {},
      puffUntil: 0
    };
    this.fishes.set(record.uid, record);
    return record;
  }

  /**
   * 复刻正版《捕鱼达人》招牌特色阵型：一网打尽 / 大三元 / 大四喜
   */
  _spawnClassicSpecialFormation() {
    const roll = Math.random();
    const fromLeft = Math.random() > 0.5;
    const baseY = 230 + Math.random() * (STAGE.HEIGHT - 460);
    const spanX = fromLeft ? STAGE.WIDTH + 340 : -(STAGE.WIDTH + 340);
    const startX = fromLeft ? -170 : STAGE.WIDTH + 170;
    const batch = [];

    if (roll < 0.36) {
      // 【一网打尽】带旋转金绿光环的特色鱼
      const pool = ['clownfish', 'sardine', 'puffer', 'angelfish', 'turtle'];
      const specId = pool[Math.floor(Math.random() * pool.length)];
      const rec = this._registerFish({
        specId,
        specialTag: 'net_all',
        spawnTime: this.oceanTime,
        duration: 18,
        pathType: 'linear_wave',
        params: { startX, spanX, baseY, waveAmp: 55, waveFreq: 2.5 }
      });
      batch.push(this._serializeFish(rec));
    } else if (roll < 0.72) {
      // 【大三元】3 条同种鱼脚踩烈焰金盘并排/纵列巡游
      const pool = ['angelfish', 'turtle', 'puffer', 'angler'];
      const specId = pool[Math.floor(Math.random() * pool.length)];
      const groupUid = this.nextGroupUid++;
      for (let i = 0; i < 3; i++) {
        const rec = this._registerFish({
          specId,
          specialTag: 'san_yuan',
          groupUid,
          spawnTime: this.oceanTime + i * 0.72,
          duration: 19,
          pathType: 'linear_wave',
          params: { startX, spanX, baseY, waveAmp: 36, waveFreq: 2 }
        });
        batch.push(this._serializeFish(rec));
      }
    } else {
      // 【大四喜】4 条同种鱼脚踩金色连环盘队列巡游
      const pool = ['clownfish', 'puffer', 'angelfish', 'turtle'];
      const specId = pool[Math.floor(Math.random() * pool.length)];
      const groupUid = this.nextGroupUid++;
      for (let i = 0; i < 4; i++) {
        const rec = this._registerFish({
          specId,
          specialTag: 'si_xi',
          groupUid,
          spawnTime: this.oceanTime + i * 0.65,
          duration: 19.5,
          pathType: 'linear_wave',
          params: { startX, spanX, baseY, waveAmp: 30, waveFreq: 2 }
        });
        batch.push(this._serializeFish(rec));
      }
    }

    if (batch.length > 0) {
      this.broadcast({ type: 'fishes_spawned', fishes: batch });
    }
  }

  _spawnRandomGroup(fastForward = false) {
    const spec = this._pickWeightedSpec();
    const count =
      spec.schoolMax > 1
        ? spec.schoolMin + Math.floor(Math.random() * (spec.schoolMax - spec.schoolMin + 1))
        : 1;

    const fromLeft = Math.random() > 0.5;
    const margin = Math.max(130, spec.length * 1.1);
    const startX = fromLeft ? -margin : STAGE.WIDTH + margin;
    const endX = fromLeft ? STAGE.WIDTH + margin : -margin;
    const startY = 120 + Math.random() * (STAGE.HEIGHT - 240);
    const endY = 120 + Math.random() * (STAGE.HEIGHT - 240);

    let p1x = STAGE.WIDTH * (0.22 + Math.random() * 0.22);
    let p2x = STAGE.WIDTH * (0.56 + Math.random() * 0.22);
    if (!fromLeft) [p1x, p2x] = [p2x, p1x];

    const p0 = { x: startX, y: startY };
    const p1 = { x: p1x, y: Math.max(110, Math.min(STAGE.HEIGHT - 110, startY + (Math.random() - 0.5) * 340)) };
    const p2 = { x: p2x, y: Math.max(110, Math.min(STAGE.HEIGHT - 110, endY + (Math.random() - 0.5) * 340)) };
    const p3 = { x: endX, y: endY };

    const duration = (STAGE.WIDTH + margin * 2 + 220) / spec.speed;
    const waveAmp = spec.tier === 'small' ? 30 + Math.random() * 24 : 18;
    const waveFreq = 2 + Math.floor(Math.random() * 3);
    const preWarm = fastForward ? Math.random() * duration * 0.65 : 0;

    const batch = [];
    for (let i = 0; i < count; i++) {
      const laneOffset = count > 1 ? (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 24 : 0;
      const rec = this._registerFish({
        specId: spec.id,
        spawnTime: this.oceanTime - preWarm + i * 0.36,
        duration,
        pathType: 'bezier',
        params: {
          p0: { x: p0.x, y: p0.y + laneOffset },
          p1: { x: p1.x, y: p1.y + laneOffset },
          p2: { x: p2.x, y: p2.y + laneOffset },
          p3: { x: p3.x, y: p3.y + laneOffset },
          waveAmp,
          waveFreq,
          wavePhase: i * 0.45
        }
      });
      batch.push(this._serializeFish(rec));
    }

    if (!fastForward) {
      this.broadcast({ type: 'fishes_spawned', fishes: batch });
    }
  }

  _triggerFishTide(byNickname = '') {
    if (this.tideWipeTimer > 0) return;
    this.waveCountdown = GAME_RULES.WAVE_INTERVAL;
    this.tideWipeTimer = 1.45;
    const nextMapIndex = (this.mapIndex + 1) % 2;

    this.broadcast({
      type: 'tide_wipe',
      duration: 1.45,
      nextMapIndex,
      byNickname
    });
  }

  _spawnTideFormation() {
    const type = this.formationIndex % 3;
    this.formationIndex += 1;
    const midY = STAGE.HEIGHT * 0.5;
    const batch = [];
    let title = '';
    let sub = '';

    if (type === 0) {
      title = '🌊 双螺旋黄金巡游阵';
      sub = '海域已切换 · 中轴黄金巨鲨与高压闪电水母列队现身！';
      for (let i = 0; i < 16; i++) {
        for (const strand of [0, 1]) {
          const rec = this._registerFish({
            specId: strand === 0 ? 'clownfish' : 'sardine',
            spawnTime: this.oceanTime + i * 0.42,
            duration: 16.5,
            pathType: 'helix',
            params: {
              startX: -90,
              spanX: STAGE.WIDTH + 220,
              midY,
              ampY: 220,
              strandPhase: strand * Math.PI
            }
          });
          batch.push(this._serializeFish(rec));
        }
      }

      ['angelfish', 'jellyfish', 'manta', 'goldshark', 'bombcrab'].forEach((id, idx) => {
        const rec = this._registerFish({
          specId: id,
          spawnTime: this.oceanTime + 0.9 + idx * 1.5,
          duration: 18.5,
          pathType: 'linear_wave',
          params: {
            startX: -200,
            spanX: STAGE.WIDTH + 420,
            baseY: midY,
            waveAmp: 28,
            waveFreq: 2
          }
        });
        batch.push(this._serializeFish(rec));
      });
    } else if (type === 1) {
      title = '🌊 深海 V 字破浪舰队阵';
      sub = '利刃剑鱼、重甲炸弹蟹与黄金巨鲨三大编队突袭！';
      const waves = [
        { lead: 'swordfish', wing: 'puffer', delay: 0 },
        { lead: 'bombcrab', wing: 'turtle', delay: 3.0 },
        { lead: 'goldshark', wing: 'angelfish', delay: 6.0 }
      ];
      for (const w of waves) {
        const leadRec = this._registerFish({
          specId: w.lead,
          spawnTime: this.oceanTime + w.delay,
          duration: 16,
          pathType: 'linear_wave',
          params: { startX: STAGE.WIDTH + 200, spanX: -(STAGE.WIDTH + 420), baseY: midY, waveAmp: 0 }
        });
        batch.push(this._serializeFish(leadRec));

        for (let rank = 1; rank <= 4; rank++) {
          for (const side of [-1, 1]) {
            const wingRec = this._registerFish({
              specId: w.wing,
              spawnTime: this.oceanTime + w.delay + rank * 0.25,
              duration: 16,
              pathType: 'linear_wave',
              params: {
                startX: STAGE.WIDTH + 200,
                spanX: -(STAGE.WIDTH + 420),
                baseY: midY + side * rank * 52,
                waveAmp: 0
              }
            });
            batch.push(this._serializeFish(wingRec));
          }
        }
      }
    } else {
      title = '🌊 四海同心双鲨护卫阵';
      sub = '全员集火圆心闪电水母与黄金巨鲨，一发连锁爆全屏！';
      [0, 4.2].forEach((delayOffset, idx) => {
        const coreRec = this._registerFish({
          specId: idx === 0 ? 'jellyfish' : 'goldshark',
          spawnTime: this.oceanTime + delayOffset,
          duration: 19,
          pathType: 'linear_wave',
          params: { startX: -200, spanX: STAGE.WIDTH + 420, baseY: midY, waveAmp: 0 }
        });
        batch.push(this._serializeFish(coreRec));

        for (let k = 0; k < 12; k++) {
          const guardRec = this._registerFish({
            specId: k % 3 === 0 ? 'angelfish' : 'sardine',
            spawnTime: this.oceanTime + delayOffset,
            duration: 19,
            pathType: 'ring_guard',
            params: {
              startX: -200,
              spanX: STAGE.WIDTH + 420,
              midY,
              baseAng: (k / 12) * Math.PI * 2,
              ringRadius: 135
            }
          });
          batch.push(this._serializeFish(guardRec));
        }
      });
    }

    this.broadcast({
      type: 'tide_started',
      mapIndex: this.mapIndex,
      oceanTime: this.oceanTime,
      title,
      sub,
      fishes: batch
    });
  }

  _triggerBoss(byNickname = '') {
    this.bossCountdown = GAME_RULES.BOSS_INTERVAL;
    const existingBoss = Array.from(this.fishes.values()).find(
      (f) => f.specId === 'dragonboss' || f.specId === 'shenlong'
    );
    if (existingBoss) {
      const spec = FISH_BY_ID[existingBoss.specId];
      this.broadcast({
        type: 'boss_alert',
        byNickname,
        bossSpecId: existingBoss.specId,
        bossName: spec.name,
        bossMultiplier: spec.multiplier
      });
      return;
    }

    // 轮流召唤「300倍 东海黄金神龙」与「250倍 黄金双髻鲨王」两位终极神兽！
    const bossSpecId = this.bossToggle % 2 === 0 ? 'shenlong' : 'dragonboss';
    this.bossToggle += 1;
    const bossSpec = FISH_BY_ID[bossSpecId];

    const fromLeft = Math.random() > 0.5;
    const margin = 420;
    const startX = fromLeft ? -margin : STAGE.WIDTH + margin;
    const endX = fromLeft ? STAGE.WIDTH + margin : -margin;

    const p0 = { x: startX, y: STAGE.HEIGHT * 0.32 };
    const p1 = { x: STAGE.WIDTH * (fromLeft ? 0.32 : 0.68), y: STAGE.HEIGHT * 0.74 };
    const p2 = { x: STAGE.WIDTH * (fromLeft ? 0.68 : 0.32), y: STAGE.HEIGHT * 0.18 };
    const p3 = { x: endX, y: STAGE.HEIGHT * 0.48 };

    const batch = [];
    const boss = this._registerFish({
      specId: bossSpecId,
      spawnTime: this.oceanTime,
      duration: 34,
      pathType: 'bezier',
      params: { p0, p1, p2, p3, waveAmp: 32, waveFreq: 3, wavePhase: 0 }
    });
    batch.push(this._serializeFish(boss));

    for (let i = 0; i < 6; i++) {
      const offsetY = (i % 2 === 0 ? -1 : 1) * (82 + Math.floor(i / 2) * 28);
      const guard = this._registerFish({
        specId: i < 2 ? 'mermaid' : 'angelfish',
        spawnTime: this.oceanTime + 0.45 * Math.floor(i / 2),
        duration: 32,
        pathType: 'bezier',
        params: {
          p0: { x: p0.x, y: p0.y + offsetY },
          p1: { x: p1.x, y: p1.y + offsetY },
          p2: { x: p2.x, y: p2.y + offsetY },
          p3: { x: p3.x, y: p3.y + offsetY },
          waveAmp: 12,
          waveFreq: 2,
          wavePhase: i
        }
      });
      batch.push(this._serializeFish(guard));
    }

    this.broadcast({
      type: 'boss_spawned',
      byNickname,
      bossSpecId,
      bossName: bossSpec.name,
      bossMultiplier: bossSpec.multiplier,
      fishes: batch
    });
  }

  /**
   * 4 大全房随机深海奇遇事件（财神金币雨 / 双倍狂欢 / 深海雷霆风暴 / 神兽献瑞巡游）
   */
  _triggerRandomOceanEvent(byNickname = '') {
    this.randomEventTimer = 34 + Math.random() * 14;
    const pool = ['double_payout', 'gold_rain', 'thunder_storm', 'mythic_parade'];
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    if (chosen === 'mythic_parade') {
      // 神兽献瑞巡游：同时召唤美人鱼 + 聚宝黄金蟾 + 幽冥巨章横跨海面！
      const fromLeft = Math.random() > 0.5;
      const startX = fromLeft ? -220 : STAGE.WIDTH + 220;
      const spanX = fromLeft ? STAGE.WIDTH + 460 : -(STAGE.WIDTH + 460);
      const paradeSpecs = [
        { specId: 'mermaid', y: STAGE.HEIGHT * 0.3, delay: 0 },
        { specId: 'goldtoad', y: STAGE.HEIGHT * 0.5, delay: 0.7 },
        { specId: 'kraken', y: STAGE.HEIGHT * 0.68, delay: 1.4 }
      ];
      const batch = [];
      for (const item of paradeSpecs) {
        const rec = this._registerFish({
          specId: item.specId,
          spawnTime: this.oceanTime + item.delay,
          duration: 21,
          pathType: 'linear_wave',
          params: { startX, spanX, baseY: item.y, waveAmp: 42, waveFreq: 2.5 }
        });
        batch.push(this._serializeFish(rec));
      }

      this.activeEvent = {
        type: 'mythic_parade',
        title: '神兽献瑞大巡游',
        desc: '深海美人鱼、聚宝黄金蟾、幽冥巨章联袂登场！',
        timer: 10,
        duration: 10,
        tickTimer: 0
      };
      this.broadcast({ type: 'fishes_spawned', fishes: batch });
      this.broadcast({
        type: 'random_event_started',
        byNickname,
        event: this._serializeEvent()
      });
      return;
    }

    const defs = {
      double_payout: {
        title: '深海狂欢双倍场',
        desc: '15秒内全桌捕获任何鱼与BOSS，奖金全部直接 ×2！',
        duration: 15
      },
      gold_rain: {
        title: '财神降临金币雨',
        desc: '12秒内漫天金币飘落，全场所有鱼捕获概率飙升 +28%！',
        duration: 12
      },
      thunder_storm: {
        title: '深海雷霆电磁风暴',
        desc: '12秒内天降高压神雷，自动帮全房玩家劈鱼连锁爆金！',
        duration: 12
      }
    };
    const d = defs[chosen];
    this.activeEvent = {
      type: chosen,
      title: d.title,
      desc: d.desc,
      timer: d.duration,
      duration: d.duration,
      tickTimer: 1.2
    };

    this.broadcast({
      type: 'random_event_started',
      byNickname,
      event: this._serializeEvent()
    });
  }

  _executeThunderStormStrike() {
    const onlinePlayers = this.seats.filter((s) => s && s.connected);
    if (onlinePlayers.length === 0) return;

    const candidates = [];
    for (const f of this.fishes.values()) {
      const pose = evaluateFishPose(f, this.oceanTime);
      if (isPoseInsideStage(pose)) {
        candidates.push({ f, spec: FISH_BY_ID[f.specId], pose });
      }
    }
    if (candidates.length === 0) return;

    // 每次落雷随机帮 1 位在线好友免费劈中 2 条鱼！
    const luckyPlayer = onlinePlayers[Math.floor(Math.random() * onlinePlayers.length)];
    const tier = CANNON_TIERS[luckyPlayer.tierIndex] || CANNON_TIERS[0];
    const capturedEvents = [];

    for (let k = 0; k < Math.min(2, candidates.length); k++) {
      const pickIdx = Math.floor(Math.random() * candidates.length);
      const { f, spec, pose } = candidates.splice(pickIdx, 1)[0];
      if (!this.fishes.has(f.uid)) continue;
      if (spec.tier === 'boss') {
        this._applyFishHit(f, spec, luckyPlayer.playerId, tier.cost * 5);
        continue;
      }
      this._executeFishCapture(
        f,
        spec,
        pose,
        luckyPlayer,
        tier.cost,
        capturedEvents,
        '天降神雷!',
        { x: Math.round(pose.x), y: 20 }
      );
    }

    if (capturedEvents.length > 0) {
      this._broadcastCaptures(luckyPlayer, capturedEvents);
    }
  }

  _serializeEvent() {
    if (!this.activeEvent) return null;
    return {
      type: this.activeEvent.type,
      title: this.activeEvent.title,
      desc: this.activeEvent.desc,
      remaining: Math.max(0, Math.ceil(this.activeEvent.timer)),
      duration: this.activeEvent.duration
    };
  }

  _serializeFish(f) {
    return {
      uid: f.uid,
      specId: f.specId,
      specialTag: f.specialTag || null,
      groupUid: f.groupUid || null,
      spawnTime: Number(f.spawnTime.toFixed(3)),
      duration: Number(f.duration.toFixed(3)),
      pathType: f.pathType,
      params: f.params,
      puffUntil: f.puffUntil
    };
  }

  _serializeSeats() {
    return this.seats.map((s, idx) => {
      if (!s || !s.connected) return null;
      const profile = this.profileStore.get(s.playerId);
      return {
        seatIndex: idx,
        playerId: s.playerId,
        nickname: s.nickname,
        coins: profile ? profile.coins : GAME_RULES.DEFAULT_HISTORICAL_COINS,
        level: profile ? profile.level : 1,
        xp: profile ? profile.xp : 0,
        tierIndex: s.tierIndex,
        angle: Number(s.angle.toFixed(3)),
        laserEnergy: Math.floor(s.laserEnergy),
        activeLaserTimer: Number(s.activeLaserTimer.toFixed(2)),
        activeLaserAngle: Number(s.activeLaserAngle.toFixed(3)),
        lockedFishUid: s.lockedFishUid,
        frenzyActive: s.skills.frenzy.activeTimer > 0,
        sessionWon: s.sessionWon,
        bigCatches: s.bigCatches
      };
    });
  }

  _serializeSeatsCompact() {
    return this.seats.map((s, idx) => {
      if (!s || !s.connected) return null;
      const profile = this.profileStore.get(s.playerId);
      return {
        seatIndex: idx,
        coins: profile ? profile.coins : 0,
        level: profile ? profile.level : 1,
        xp: profile ? profile.xp : 0,
        tierIndex: s.tierIndex,
        laserEnergy: Math.floor(s.laserEnergy),
        lockedFishUid: s.lockedFishUid,
        frenzyActive: s.skills.frenzy.activeTimer > 0,
        reliefActive: s.reliefActive,
        reliefSec: Math.max(1, Math.ceil(s.reliefTimer)),
        skills: {
          freeze: { active: Number(s.skills.freeze.activeTimer.toFixed(1)), cd: Number(s.skills.freeze.cdTimer.toFixed(1)) },
          lock: { active: Number(s.skills.lock.activeTimer.toFixed(1)), cd: Number(s.skills.lock.cdTimer.toFixed(1)) },
          frenzy: { active: Number(s.skills.frenzy.activeTimer.toFixed(1)), cd: Number(s.skills.frenzy.cdTimer.toFixed(1)) }
        },
        sessionWon: s.sessionWon,
        bigCatches: s.bigCatches
      };
    });
  }

  _send(ws, payload) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  broadcast(payload) {
    const raw = JSON.stringify(payload);
    for (const s of this.seats) {
      if (s && s.connected && s.ws && s.ws.readyState === 1) {
        s.ws.send(raw);
      }
    }
  }

  broadcastExcept(excludePlayerId, payload) {
    const raw = JSON.stringify(payload);
    for (const s of this.seats) {
      if (s && s.connected && s.playerId !== excludePlayerId && s.ws && s.ws.readyState === 1) {
        s.ws.send(raw);
      }
    }
  }
}
