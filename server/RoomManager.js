import { GAME_RULES } from '../shared/constants.js';
import { GameRoom } from './GameRoom.js';
import { GitHubStorage } from './GitHubStorage.js';

const PERMANENT_CODES = new Set(['8888', '6666', '9999']);

function getChinaDateStr() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

/**
 * 玩家历史金币、等级与图鉴权威档案库（支持 GitHub 仓库云端持久化 + 本地镜像备份）
 */
class ProfileStore {
  constructor() {
    this.profiles = new Map();
    this.storage = new GitHubStorage();
  }

  async init() {
    const loaded = await this.storage.load();
    for (const [id, rec] of Object.entries(loaded || {})) {
      if (!id || !rec || typeof rec !== 'object') continue;
      this.profiles.set(id, {
        playerId: id,
        nickname: String(rec.nickname || '深海猎手').slice(0, 14),
        coins: Number.isFinite(rec.coins) ? Math.max(0, Math.floor(rec.coins)) : GAME_RULES.DEFAULT_HISTORICAL_COINS,
        level: Number.isInteger(rec.level) && rec.level >= 1 ? rec.level : 1,
        xp: Number.isFinite(rec.xp) && rec.xp >= 0 ? Math.floor(rec.xp) : 0,
        totalCaught: Number.isFinite(rec.totalCaught) ? Math.max(0, Math.floor(rec.totalCaught)) : 0,
        totalEarned: Number.isFinite(rec.totalEarned) ? Math.max(0, Math.floor(rec.totalEarned)) : 0,
        bestSingleWin: Number.isFinite(rec.bestSingleWin) ? Math.max(0, Math.floor(rec.bestSingleWin)) : 0,
        fishStats: rec.fishStats && typeof rec.fishStats === 'object' ? rec.fishStats : {},
        lastDailyClaim: rec.lastDailyClaim || '',
        updatedAt: rec.updatedAt || Date.now()
      });
    }
  }

  _serializeAll() {
    const obj = {};
    for (const [id, p] of this.profiles.entries()) {
      obj[id] = p;
    }
    return {
      version: 2,
      updatedAt: new Date().toISOString(),
      profiles: obj
    };
  }

  _markDirty() {
    this.storage.scheduleSave(() => this._serializeAll());
  }

  async flushNow() {
    await this.storage.flushToGitHub(true);
  }

  getStorageStatus() {
    return {
      ...this.storage.getStatus(),
      profilesCount: this.profiles.size
    };
  }

  getXpNeeded(level) {
    return 100 + (level - 1) * 80;
  }

  get(playerId) {
    return this.profiles.get(playerId) || null;
  }

  getOrCreate(playerId, { nickname, coins, level, xp, totalCaught, totalEarned, bestSingleWin, fishStats } = {}) {
    const cleanName = String(nickname || '深海猎手').trim().slice(0, 14) || '深海猎手';
    let prof = this.profiles.get(playerId);

    if (!prof) {
      const validCoins =
        typeof coins === 'number' && Number.isFinite(coins) && coins >= 0
          ? Math.min(99_999_999, Math.floor(coins))
          : GAME_RULES.DEFAULT_HISTORICAL_COINS;
      const validLevel =
        typeof level === 'number' && Number.isInteger(level) && level >= 1
          ? Math.min(999, level)
          : 1;
      const validXp =
        typeof xp === 'number' && Number.isFinite(xp) && xp >= 0
          ? Math.floor(xp)
          : 0;

      prof = {
        playerId,
        nickname: cleanName,
        coins: validCoins,
        level: validLevel,
        xp: validXp,
        totalCaught: Number.isFinite(totalCaught) ? Math.max(0, Math.floor(totalCaught)) : 0,
        totalEarned: Number.isFinite(totalEarned) ? Math.max(0, Math.floor(totalEarned)) : 0,
        bestSingleWin: Number.isFinite(bestSingleWin) ? Math.max(0, Math.floor(bestSingleWin)) : 0,
        fishStats: fishStats && typeof fishStats === 'object' ? { ...fishStats } : {},
        lastDailyClaim: '',
        updatedAt: Date.now()
      };
      this.profiles.set(playerId, prof);
      this._markDirty();
    } else if (nickname && prof.nickname !== cleanName) {
      prof.nickname = cleanName;
      prof.updatedAt = Date.now();
      this._markDirty();
    }

    return prof;
  }

  spendCoins(playerId, amount) {
    const prof = this.profiles.get(playerId);
    if (!prof) return 0;
    prof.coins = Math.max(0, prof.coins - amount);
    prof.updatedAt = Date.now();
    this._markDirty();
    return prof.coins;
  }

  addCoins(playerId, amount) {
    const prof = this.profiles.get(playerId);
    if (!prof) return { coins: 0, level: 1, xp: 0 };
    prof.coins += amount;
    prof.updatedAt = Date.now();
    this._markDirty();
    return { coins: prof.coins, level: prof.level, xp: prof.xp };
  }

  claimDailyBonus(playerId, fallbackProfile = {}) {
    const prof = this.getOrCreate(playerId, fallbackProfile);
    const today = getChinaDateStr();
    if (prof.lastDailyClaim === today) {
      return { ok: false, alreadyClaimed: true, message: '今日签到福利已领取，明天再来吧！', profile: prof };
    }
    const bonus = 10000;
    prof.coins += bonus;
    prof.lastDailyClaim = today;
    prof.updatedAt = Date.now();
    this._markDirty();
    return { ok: true, bonus, today, profile: prof };
  }

  recordCapture(playerId, specId, goldWon, xpGained) {
    const prof = this.profiles.get(playerId);
    if (!prof) return { coins: 0, level: 1, xp: 0, leveledUp: false, bonusCoins: 0 };

    prof.coins += goldWon;
    prof.xp += xpGained;
    prof.totalCaught = (prof.totalCaught || 0) + 1;
    prof.totalEarned = (prof.totalEarned || 0) + goldWon;
    if (goldWon > (prof.bestSingleWin || 0)) {
      prof.bestSingleWin = goldWon;
    }
    if (!prof.fishStats) prof.fishStats = {};
    if (!prof.fishStats[specId]) prof.fishStats[specId] = { caught: 0, gold: 0 };
    prof.fishStats[specId].caught += 1;
    prof.fishStats[specId].gold += goldWon;

    let leveledUp = false;
    let bonusCoins = 0;
    while (prof.xp >= this.getXpNeeded(prof.level)) {
      prof.xp -= this.getXpNeeded(prof.level);
      prof.level += 1;
      const reward = prof.level * 150;
      prof.coins += reward;
      bonusCoins += reward;
      leveledUp = true;
    }

    prof.updatedAt = Date.now();
    this._markDirty();

    return {
      coins: prof.coins,
      level: prof.level,
      xp: prof.xp,
      leveledUp,
      bonusCoins
    };
  }

  getLeaderboard(limit = 15) {
    return Array.from(this.profiles.values())
      .sort((a, b) => (b.coins || 0) - (a.coins || 0))
      .slice(0, limit)
      .map((p) => ({
        playerId: p.playerId,
        nickname: p.nickname,
        coins: p.coins,
        level: p.level,
        bestSingleWin: p.bestSingleWin || 0,
        totalCaught: p.totalCaught || 0
      }));
  }

  getPublicProfile(playerId) {
    const p = this.profiles.get(playerId);
    if (!p) return null;
    const today = getChinaDateStr();
    return {
      playerId: p.playerId,
      nickname: p.nickname,
      coins: p.coins,
      level: p.level,
      xp: p.xp,
      totalCaught: p.totalCaught || 0,
      totalEarned: p.totalEarned || 0,
      bestSingleWin: p.bestSingleWin || 0,
      fishStats: p.fishStats || {},
      dailyClaimed: p.lastDailyClaim === today
    };
  }
}

export class RoomManager {
  constructor() {
    this.profileStore = new ProfileStore();
    this.rooms = new Map(); // roomCode -> GameRoom

    // 常驻 3 大精选 3D 主题场次大厅（新手欢乐场 / 深海千炮场 / 东海神龙至尊场）
    this.createRoom({
      roomCode: '8888',
      roomName: '珊瑚浅湾 · 经典欢乐场',
      isPublic: true,
      lootMode: 'steal',
      arenaId: 'coral',
      recommendedRange: '10~100炮',
      tag: '新手爆金 · 街机抢鱼',
      mapIndex: 0,
      isPermanent: true
    });

    this.createRoom({
      roomCode: '6666',
      roomName: '深海遗迹 · 千炮狂欢场',
      isPublic: true,
      lootMode: 'steal',
      arenaId: 'ruins',
      recommendedRange: '50~500炮',
      tag: '奇遇频发 · 千炮连射',
      mapIndex: 1,
      isPermanent: true
    });

    this.createRoom({
      roomCode: '9999',
      roomName: '神龙禁域 · 至尊万金场',
      isPublic: true,
      lootMode: 'coop',
      arenaId: 'dragon',
      recommendedRange: '100~1000炮',
      tag: '300倍神龙 · 合作分红',
      mapIndex: 0,
      isPermanent: true
    });

    // 30Hz 服务端权威主循环
    this.lastTick = performance.now();
    setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.005, (now - this.lastTick) / 1000));
      this.lastTick = now;

      for (const [code, room] of this.rooms.entries()) {
        room.update(dt);
        if (!PERMANENT_CODES.has(code) && room.playerCount === 0 && Date.now() - room.lastActivityAt > 300_000) {
          this.rooms.delete(code);
        }
      }
    }, 33);
  }

  async initStorage() {
    await this.profileStore.init();
  }

  async flushStorage() {
    await this.profileStore.flushNow();
  }

  generateRoomCode() {
    for (let tries = 0; tries < 200; tries++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!this.rooms.has(code)) return code;
    }
    return String(Date.now()).slice(-4);
  }

  createRoom({
    roomCode,
    roomName,
    isPublic = true,
    lootMode = 'steal',
    arenaId = 'custom',
    recommendedRange = '10~1000炮',
    tag = '好友专属房',
    mapIndex = 0,
    isPermanent = false
  } = {}) {
    const code = roomCode || this.generateRoomCode();
    const room = new GameRoom({
      roomCode: code,
      roomName: roomName || `${code}号好友渔场`,
      isPublic,
      lootMode,
      arenaId,
      recommendedRange,
      tag,
      mapIndex,
      isPermanent,
      profileStore: this.profileStore
    });
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code) {
    return this.rooms.get(String(code || '').trim()) || null;
  }

  findQuickJoinRoom() {
    // 优先匹配常驻公开场或已有玩家但未满 6 人的公开房
    const candidates = Array.from(this.rooms.values()).filter(
      (r) => r.isPublic && r.playerCount < GAME_RULES.MAX_PLAYERS
    );
    candidates.sort((a, b) => b.playerCount - a.playerCount);
    if (candidates.length > 0) return candidates[0];
    return this.createRoom({
      roomName: `深海公开大厅 #${this.rooms.size + 1}`,
      isPublic: true,
      lootMode: 'steal'
    });
  }

  getTotalOnlinePlayers() {
    let total = 0;
    for (const r of this.rooms.values()) {
      total += r.playerCount;
    }
    return total;
  }

  listPublicRooms() {
    return Array.from(this.rooms.values())
      .filter((r) => r.isPublic)
      .map((r) => r.getSummary());
  }

  getLobbySnapshot(playerId = null) {
    return {
      rooms: this.listPublicRooms(),
      leaderboard: this.profileStore.getLeaderboard(12),
      storage: this.profileStore.getStorageStatus(),
      totalOnline: this.getTotalOnlinePlayers(),
      profile: playerId ? this.profileStore.getPublicProfile(playerId) : null
    };
  }
}
