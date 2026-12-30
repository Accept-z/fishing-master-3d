import { GAME_RULES } from '../../shared/constants.js';

const PROFILE_KEY = 'fishing_master_online_profile_v2';
const TAB_PLAYER_ID_KEY = 'fishing_master_tab_player_id_v2';

function makeFriendlyCloudId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seg1 = '';
  let seg2 = '';
  for (let i = 0; i < 4; i++) {
    seg1 += chars[Math.floor(Math.random() * chars.length)];
    seg2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `FM-${seg1}-${seg2}`;
}

export class ProfileStorage {
  constructor() {
    this.data = this._load();
    this.playerId = this._initPlayerId();
    this._saveTimer = null;
    this._dirty = false;

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => this.flushSave());
    }
  }

  _defaultData() {
    const randSuffix = Math.floor(100 + Math.random() * 900);
    return {
      primaryPlayerId: makeFriendlyCloudId(),
      nickname: `深海猎手${randSuffix}`,
      coins: GAME_RULES.DEFAULT_HISTORICAL_COINS,
      level: 1,
      xp: 0,
      muted: false,
      themeId: 'classic',
      totalCaught: 0,
      totalEarned: 0,
      bestSingleWin: 0,
      fishStats: {}
    };
  }

  _load() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) {
        const d = this._defaultData();
        localStorage.setItem(PROFILE_KEY, JSON.stringify(d));
        return d;
      }
      const parsed = JSON.parse(raw);
      const merged = {
        ...this._defaultData(),
        ...parsed,
        fishStats: parsed.fishStats || {}
      };
      // 把老版本的冗长 p_xxx ID 平滑保持或确保存在
      if (!merged.primaryPlayerId) merged.primaryPlayerId = makeFriendlyCloudId();
      return merged;
    } catch {
      return this._defaultData();
    }
  }

  _initPlayerId() {
    try {
      // 默认使用持久化主账号 ID 以实现关浏览器重开 / GitHub 云端同步；
      // 若地址栏带 ?multi=1 则按标签页分配独立分身 ID，方便同机多开测试
      const params = new URLSearchParams(window.location.search);
      if (params.get('multi') === '1') {
        const existing = sessionStorage.getItem(TAB_PLAYER_ID_KEY);
        if (existing) return existing;
        const fresh = makeFriendlyCloudId();
        sessionStorage.setItem(TAB_PLAYER_ID_KEY, fresh);
        return fresh;
      }
      return this.data.primaryPlayerId;
    } catch {
      return this.data.primaryPlayerId;
    }
  }

  save(immediate = false) {
    if (immediate) {
      this.flushSave();
      return;
    }
    this._dirty = true;
    if (!this._saveTimer) {
      this._saveTimer = setTimeout(() => {
        this._saveTimer = null;
        this.flushSave();
      }, 2000);
    }
  }

  flushSave() {
    if (!this._dirty && this._saveTimer === null) return;
    this._dirty = false;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(this.data));
    } catch {}
  }

  getXpNeeded(level = this.data.level) {
    return 100 + (level - 1) * 80;
  }

  setNickname(name) {
    const clean = String(name || '').trim().slice(0, 14);
    if (clean) {
      this.data.nickname = clean;
      this.save(true);
    }
    return this.data.nickname;
  }

  syncAuthoritativeBalance({ coins, level, xp }) {
    if (typeof coins === 'number' && Number.isFinite(coins)) {
      this.data.coins = Math.max(0, Math.floor(coins));
    }
    if (typeof level === 'number' && level >= 1) {
      this.data.level = level;
    }
    if (typeof xp === 'number' && xp >= 0) {
      this.data.xp = Math.floor(xp);
    }
    this.save();
  }

  /**
   * 合并从 GitHub 云端恢复的完整账号数据（支持跨设备通过存档码恢复金币、等级与 16 种图鉴）
   */
  applyCloudProfile(cloud, switchId = false) {
    if (!cloud || typeof cloud !== 'object') return;
    if (switchId && cloud.playerId) {
      this.data.primaryPlayerId = cloud.playerId;
      this.playerId = cloud.playerId;
    }
    if (cloud.nickname) this.data.nickname = cloud.nickname;
    if (typeof cloud.coins === 'number' && Number.isFinite(cloud.coins)) {
      this.data.coins = Math.max(0, Math.floor(cloud.coins));
    }
    if (typeof cloud.level === 'number' && cloud.level >= 1) {
      this.data.level = cloud.level;
    }
    if (typeof cloud.xp === 'number' && cloud.xp >= 0) {
      this.data.xp = Math.floor(cloud.xp);
    }
    if (typeof cloud.totalCaught === 'number') {
      this.data.totalCaught = Math.max(this.data.totalCaught || 0, cloud.totalCaught);
    }
    if (typeof cloud.totalEarned === 'number') {
      this.data.totalEarned = Math.max(this.data.totalEarned || 0, cloud.totalEarned);
    }
    if (typeof cloud.bestSingleWin === 'number') {
      this.data.bestSingleWin = Math.max(this.data.bestSingleWin || 0, cloud.bestSingleWin);
    }
    if (cloud.fishStats && typeof cloud.fishStats === 'object') {
      const merged = { ...(this.data.fishStats || {}) };
      for (const [k, v] of Object.entries(cloud.fishStats)) {
        const cur = merged[k] || { caught: 0, gold: 0 };
        merged[k] = {
          caught: Math.max(cur.caught || 0, v.caught || 0),
          gold: Math.max(cur.gold || 0, v.gold || 0)
        };
      }
      this.data.fishStats = merged;
    }
    this._dirty = true;
    this.save(true);
  }

  recordLocalPokedex(specId, goldWon) {
    this.data.totalCaught += 1;
    this.data.totalEarned += goldWon;
    if (goldWon > this.data.bestSingleWin) {
      this.data.bestSingleWin = goldWon;
    }
    if (!this.data.fishStats[specId]) {
      this.data.fishStats[specId] = { caught: 0, gold: 0 };
    }
    this.data.fishStats[specId].caught += 1;
    this.data.fishStats[specId].gold += goldWon;
    this.save();
  }

  setMuted(muted) {
    this.data.muted = Boolean(muted);
    this.save();
  }

  setTheme(themeId) {
    this.data.themeId = themeId;
    this.save(true);
  }

  resetHistory() {
    const keepName = this.data.nickname;
    this.data = this._defaultData();
    this.data.nickname = keepName;
    this.playerId = this.data.primaryPlayerId;
    this._dirty = true;
    this.save(true);
    return this.data;
  }
}
