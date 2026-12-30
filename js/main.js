import { QUICK_EMOTES, SEAT_LAYOUTS } from '../shared/constants.js';
import { FISH_CATALOG } from '../shared/fishCatalog.js';
import { AssetLoader } from './render/AssetLoader.js';
import { OCEAN_THEMES } from './render/RealisticOceanRenderer.js';
import { ProfileStorage } from './core/ProfileStorage.js';
import { AudioManager } from './core/AudioManager.js';
import { SocketClient } from './net/SocketClient.js';
import { ClientGame } from './core/ClientGame.js';

const el = {
  canvas: document.getElementById('game-canvas'),
  gameplayHud: document.getElementById('gameplay-hud'),
  roomCode: document.getElementById('ui-room-code'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  btnOpenLobby: document.getElementById('btn-open-lobby'),
  btnLootSwitch: document.getElementById('btn-loot-switch'),
  optSteal: document.getElementById('opt-mode-steal'),
  optCoop: document.getElementById('opt-mode-coop'),
  netDot: document.getElementById('ui-net-dot'),
  waveTimer: document.getElementById('ui-wave-timer'),
  ping: document.getElementById('ui-ping'),
  fps: document.getElementById('ui-fps'),

  btnTheme: document.getElementById('btn-theme'),
  panelTheme: document.getElementById('panel-theme'),
  themeList: document.getElementById('theme-list'),

  btnRank: document.getElementById('btn-rank'),
  panelRank: document.getElementById('panel-rank'),
  rankCount: document.getElementById('ui-rank-count'),
  rankList: document.getElementById('rank-list'),

  btnEmoteToggle: document.getElementById('btn-emote-toggle'),
  panelEmotes: document.getElementById('panel-emotes'),
  emoteGrid: document.getElementById('emote-grid'),

  btnRandomEvent: document.getElementById('btn-random-event'),
  btnSpawnTide: document.getElementById('btn-spawn-tide'),
  btnSpawnBoss: document.getElementById('btn-spawn-boss'),
  btnPokedex: document.getElementById('btn-pokedex'),
  btnSound: document.getElementById('btn-sound'),
  soundIcon: document.getElementById('ui-sound-icon'),

  toastBar: document.getElementById('toast-bar'),
  eventStatusBar: document.getElementById('event-status-bar'),
  eventTitle: document.getElementById('ui-event-title'),
  eventDesc: document.getElementById('ui-event-desc'),
  eventTime: document.getElementById('ui-event-time'),
  eventFill: document.getElementById('ui-event-fill'),
  bannerBoss: document.getElementById('banner-boss'),
  bossBannerTitle: document.getElementById('ui-boss-banner-title'),
  bannerTide: document.getElementById('banner-tide'),
  tideTitle: document.getElementById('ui-tide-title'),
  tideSub: document.getElementById('ui-tide-sub'),
  bannerRelief: document.getElementById('banner-relief'),
  reliefSec: document.getElementById('ui-relief-sec'),
  bossHpBar: document.getElementById('boss-hp-bar'),
  bossTitle: document.getElementById('ui-boss-title'),
  bossBreakText: document.getElementById('ui-boss-break'),
  bossFill: document.getElementById('ui-boss-fill'),
  gunnerStrip: document.getElementById('ui-gunner-strip'),
  jackpotCard: document.getElementById('ui-jackpot-card'),
  jackpotNum: document.getElementById('ui-jackpot-num'),
  feverBadge: document.getElementById('fever-badge'),
  feverCount: document.getElementById('ui-fever-count'),
  feverSub: document.getElementById('ui-fever-sub'),
  megawinWheel: document.getElementById('megawin-wheel'),
  megawinTag: document.getElementById('ui-megawin-tag'),
  megawinFish: document.getElementById('ui-megawin-fish'),
  megawinCoins: document.getElementById('ui-megawin-coins'),
  lockHint: document.getElementById('lock-hint'),

  mySeat: document.getElementById('ui-my-seat'),
  level: document.getElementById('ui-level'),
  coins: document.getElementById('ui-coins'),
  coinPanel: document.getElementById('ui-coin-target'),
  xpFill: document.getElementById('ui-xp-fill'),
  comboPill: document.getElementById('ui-combo-pill'),
  comboNum: document.getElementById('ui-combo-num'),

  btnCannonDown: document.getElementById('btn-cannon-down'),
  btnCannonUp: document.getElementById('btn-cannon-up'),
  cannonName: document.getElementById('ui-cannon-name'),
  cannonCost: document.getElementById('ui-cannon-cost'),
  btnAutoFire: document.getElementById('btn-autofire'),
  laserFill: document.getElementById('ui-laser-fill'),
  laserText: document.getElementById('ui-laser-text'),
  btnLaser: document.getElementById('btn-laser'),

  skillBtns: {
    freeze: document.getElementById('skill-freeze'),
    lock: document.getElementById('skill-lock'),
    frenzy: document.getElementById('skill-frenzy')
  },
  skillCds: {
    freeze: document.getElementById('cd-freeze'),
    lock: document.getElementById('cd-lock'),
    frenzy: document.getElementById('cd-frenzy')
  },

  // 全屏 3D 电玩城主大厅
  modalLobby: document.getElementById('modal-lobby'),
  btnCloseLobby: document.getElementById('btn-close-lobby'),
  lobbyStorageBadge: document.getElementById('lobby-storage-badge'),
  lobbyStorageText: document.getElementById('lobby-storage-text'),
  lobbyOnlineCount: document.getElementById('lobby-online-count'),
  inputNickname: document.getElementById('input-nickname'),
  lobbyCoins: document.getElementById('lobby-history-coins'),
  lobbyLv: document.getElementById('lobby-history-lv'),
  btnDailyBonus: document.getElementById('btn-daily-bonus'),
  btnLobbyPokedex: document.getElementById('btn-lobby-pokedex'),
  lobbyInviteBanner: document.getElementById('lobby-invite-banner'),
  lobbyToast: document.getElementById('lobby-toast'),
  lobbyError: document.getElementById('lobby-error'),
  inputRoomCode: document.getElementById('input-room-code'),
  btnJoinCode: document.getElementById('btn-join-code'),
  btnQuickJoin: document.getElementById('btn-quick-join'),
  btnRefreshRooms: document.getElementById('btn-refresh-rooms'),
  publicRoomsList: document.getElementById('public-rooms-list'),
  inputRoomName: document.getElementById('input-room-name'),
  inputRoomPublic: document.getElementById('input-room-public'),
  cardModeSteal: document.getElementById('card-mode-steal'),
  cardModeCoop: document.getElementById('card-mode-coop'),
  btnCreateRoom: document.getElementById('btn-create-room'),
  lobbyLeaderboard: document.getElementById('lobby-leaderboard'),
  lobbyCloudId: document.getElementById('lobby-cloud-id'),
  btnCopyCloudId: document.getElementById('btn-copy-cloud-id'),
  inputRestoreId: document.getElementById('input-restore-id'),
  btnRestoreCloud: document.getElementById('btn-restore-cloud'),

  // 图鉴
  modalPokedex: document.getElementById('modal-pokedex'),
  btnClosePokedex: document.getElementById('btn-close-pokedex'),
  pokedexGrid: document.getElementById('pokedex-grid'),
  statTotalCaught: document.getElementById('stat-total-caught'),
  statTotalEarned: document.getElementById('stat-total-earned'),
  statBestWin: document.getElementById('stat-best-win'),
  statUnlocked: document.getElementById('stat-unlocked'),
  btnResetSave: document.getElementById('btn-reset-save')
};

const profile = new ProfileStorage();
const audio = new AudioManager(profile.data.muted);
const assets = new AssetLoader();

let toastTimer = null;
let bossTimer = null;
let tideTimer = null;
let megaTimer = null;
let bounceTimer = null;
let megaAnimFrame = null;
let jackpotAmount = 8864200 + Math.floor(Math.random() * 125000);

// 全桌彩金池实时滚分心跳（轻量化低频 DOM 更新，0 卡顿且持续营造高能街机大奖氛围）
setInterval(() => {
  if (!el.jackpotNum) return;
  jackpotAmount += 20 + Math.floor(Math.random() * 140);
  if (jackpotAmount > 99999999) jackpotAmount = 8888888;
  el.jackpotNum.textContent = jackpotAmount.toLocaleString();
}, 380);

function animateMegaWinNumber(targetCoins) {
  if (megaAnimFrame) cancelAnimationFrame(megaAnimFrame);
  const startAt = performance.now();
  const duration = 560;
  const tick = (now) => {
    const t = Math.min(1, (now - startAt) / duration);
    const ease = 1 - Math.pow(1 - t, 3);
    const val = Math.max(1, Math.round(targetCoins * ease));
    el.megawinCoins.textContent = `+${val.toLocaleString()}`;
    if (t < 1) {
      megaAnimFrame = requestAnimationFrame(tick);
    } else {
      megaAnimFrame = null;
    }
  };
  megaAnimFrame = requestAnimationFrame(tick);
}

const SOUND_ON_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14"/></svg>';
const SOUND_OFF_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fca5a5" stroke-width="2.2"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>';

let lastMutedRendered = null;
function renderSoundIcon(muted) {
  if (lastMutedRendered === muted) return;
  lastMutedRendered = muted;
  el.soundIcon.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
}

let lobbyToastTimer = null;
function showLobbyToast(text) {
  if (!el.lobbyToast) return;
  el.lobbyToast.textContent = text;
  el.lobbyToast.classList.remove('hidden');
  clearTimeout(lobbyToastTimer);
  lobbyToastTimer = setTimeout(() => el.lobbyToast.classList.add('hidden'), 3200);
}

function showToast(text) {
  el.toastBar.textContent = text;
  el.toastBar.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toastBar.classList.add('hidden'), 3200);
}

function switchView(mode) {
  const inLobby = mode === 'lobby';
  document.body.classList.toggle('in-lobby', inLobby);
  el.modalLobby.classList.toggle('hidden', !inLobby);
  el.gameplayHud.classList.toggle('hidden', inLobby);
}

function formatSec(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

let game = null;

const socket = new SocketClient({
  onConnectionChange(online) {
    el.netDot.classList.toggle('offline', !online);
    if (!online) {
      el.ping.textContent = '重连中...';
      if (el.lobbyStorageText) el.lobbyStorageText.textContent = '服务器连接中...';
    } else {
      // 连上服务器立即上报自身存档状态以同步云端余额与全服排行榜
      socket.send({
        type: 'get_lobby_state',
        ...getAuthProfilePayload(),
        totalCaught: profile.data.totalCaught,
        totalEarned: profile.data.totalEarned,
        bestSingleWin: profile.data.bestSingleWin,
        fishStats: profile.data.fishStats
      });
    }
  },
  onPing(ms) {
    el.ping.textContent = `${ms}ms`;
  },
  onMessage(msg) {
    if (msg.type === 'lobby_state' || msg.type === 'lobby_rooms' || msg.type === 'left_room') {
      renderGrandLobbyState(msg);
      return;
    }
    if (msg.type === 'daily_result') {
      if (msg.profile) {
        profile.applyCloudProfile(msg.profile, false);
        refreshLobbyProfileView(msg.profile.dailyClaimed);
      }
      if (msg.ok) {
        audio.playBigWin();
      }
      showLobbyToast(msg.message);
      return;
    }
    if (msg.type === 'restore_result') {
      if (msg.ok && msg.profile) {
        profile.applyCloudProfile(msg.profile, true);
        refreshLobbyProfileView(msg.profile.dailyClaimed);
        el.inputRestoreId.value = '';
        audio.playLevelUp();
        showLobbyToast(`已从云端恢复账号「${msg.profile.nickname}」，余额 ${msg.profile.coins.toLocaleString()} 金币！`);
      } else {
        el.lobbyError.textContent = msg.message || '恢复云存档失败';
        el.lobbyError.classList.remove('hidden');
      }
      return;
    }
    if (msg.type === 'join_error') {
      el.lobbyError.textContent = msg.message;
      el.lobbyError.classList.remove('hidden');
      switchView('lobby');
      return;
    }
    game?.onServerMessage(msg);
  }
});

game = new ClientGame({
  canvas: el.canvas,
  assets,
  profile,
  socket,
  audio,
  uiCallbacks: {
    onEnteredRoom({ roomCode }) {
      switchView('game');
      el.btnCloseLobby.classList.add('hidden');
      el.lobbyError.classList.add('hidden');

      // 同步更新浏览器地址栏 ?room=XXXX 方便直接复制 URL 分享给朋友
      const url = new URL(window.location.href);
      url.searchParams.set('room', roomCode);
      window.history.replaceState({}, '', url.toString());
    },

    onToast(text) {
      showToast(text);
    },

    onHudUpdate(data) {
      el.roomCode.textContent = data.roomCode || '----';
      el.mySeat.textContent = data.mySeatName;
      el.coins.textContent = data.coins.toLocaleString();
      el.level.textContent = data.level;
      el.xpFill.style.width = `${Math.min(100, (data.xp / data.xpNeeded) * 100).toFixed(1)}%`;

      el.lobbyCoins.textContent = data.coins.toLocaleString();
      el.lobbyLv.textContent = `Lv.${data.level}`;

      // 实时刷新顶部「街机抢鱼 ⇄ 合作分红」开关高亮状态
      el.optSteal.classList.toggle('active', data.lootMode === 'steal');
      el.optCoop.classList.toggle('active', data.lootMode === 'coop');
      el.btnLootSwitch.title = data.isHost
        ? '你是房主：点击立即切换「街机抢鱼模式」与「合作分红模式」'
        : `当前模式：${data.lootMode === 'coop' ? '合作分红' : '街机抢鱼'}（房主可切换）`;

      el.waveTimer.textContent = `鱼潮 ${formatSec(data.waveCountdown)}`;
      if (el.fps && typeof data.fps === 'number') {
        el.fps.textContent = `${data.fps} FPS`;
      }
      el.cannonName.textContent = data.tier.name;
      el.cannonCost.textContent = data.tier.cost;
      if (el.gunnerStrip) {
        if (data.tier.color) el.gunnerStrip.style.setProperty('--tier-color', data.tier.color);
        el.gunnerStrip.dataset.power = (data.tierIndex || 0) >= 4 ? 'high' : 'normal';
        el.gunnerStrip.dataset.frenzy = data.frenzyActive ? 'true' : 'false';
      }

      const pct = Math.min(100, Math.floor((data.laserEnergy / data.laserMax) * 100));
      el.laserFill.style.width = `${pct}%`;
      el.laserText.textContent = data.laserFiring
        ? '激光喷射中'
        : data.laserArmed
          ? '点击海面发射'
          : pct >= 100
            ? '满能就绪'
            : `激光 ${pct}%`;

      const ready = pct >= 100 && !data.laserFiring;
      el.btnLaser.disabled = !ready;
      el.btnLaser.classList.toggle('ready', ready && !data.laserArmed);
      el.btnLaser.classList.toggle('armed', data.laserArmed);

      el.btnAutoFire.classList.toggle('active-toggle', data.autoFire);
      renderSoundIcon(data.muted);

      el.comboPill.classList.toggle('hidden', data.comboCount < 2);
      el.comboNum.textContent = data.comboCount;

      // 燃血连击 FEVER 徽章 (>=4连显示，>=8连进入狂热爆率加成)
      if (data.comboCount >= 4) {
        el.feverBadge.classList.remove('hidden');
        el.feverCount.textContent = `${data.comboCount} HIT!`;
        el.feverSub.textContent = data.comboCount >= 8 ? '狂热 FEVER · 爆率+18%' : '连续爆金中';
      } else {
        el.feverBadge.classList.add('hidden');
      }

      // 实时深海随机奇遇事件倒计时条 + 动态进度轨
      if (data.activeEvent) {
        el.eventStatusBar.classList.remove('hidden');
        el.eventStatusBar.dataset.eventType = data.activeEvent.type || '';
        el.eventTitle.textContent = data.activeEvent.title;
        el.eventDesc.textContent = data.activeEvent.desc;
        el.eventTime.textContent = `${data.activeEvent.remaining}s`;
        if (el.eventFill && data.activeEvent.duration > 0) {
          const ratio = Math.max(0, Math.min(100, (data.activeEvent.remaining / data.activeEvent.duration) * 100));
          el.eventFill.style.width = `${ratio.toFixed(1)}%`;
        }
      } else {
        el.eventStatusBar.classList.add('hidden');
      }

      // 神龙 / 鲨王 BOSS 破甲暴击进度条
      if (data.bossInfo) {
        el.bossHpBar.classList.remove('hidden');
        el.bossHpBar.dataset.bossType = data.bossInfo.specId || 'dragonboss';
        if (el.bossTitle) {
          el.bossTitle.textContent = `${data.bossInfo.name || '黄金双髻鲨王'} · ${data.bossInfo.multiplier || 250}倍至尊BOSS`;
        }
        const bp = Math.round((data.bossInfo.armorBreak || 0) * 100);
        el.bossBreakText.textContent = `破甲暴击蓄力 ${bp}%`;
        el.bossFill.style.width = `${Math.max(8, bp)}%`;
      } else {
        el.bossHpBar.classList.add('hidden');
      }

      el.bannerRelief.classList.toggle('hidden', !data.reliefActive);
      el.reliefSec.textContent = data.reliefSec;

      el.lockHint.classList.toggle('hidden', (data.skills.lock?.active || 0) <= 0);

      for (const id of ['freeze', 'lock', 'frenzy']) {
        const st = data.skills[id] || { active: 0, cd: 0 };
        el.skillBtns[id].classList.toggle('skill-active', st.active > 0);
        if (st.cd > 0 && st.active <= 0) {
          el.skillCds[id].classList.remove('hidden');
          el.skillCds[id].textContent = `${Math.ceil(st.cd)}s`;
        } else {
          el.skillCds[id].classList.add('hidden');
        }
      }

      if (!el.panelRank.classList.contains('hidden')) {
        renderRankList(data.seats, data.hostPlayerId);
      }
    },

    onBanner(type, payload) {
      if (type === 'boss') {
        // 互斥显示：弹出 BOSS 预警时立即收起鱼潮/奇遇大横幅，绝不双层叠加遮挡视线
        el.bannerTide.classList.add('hidden');
        clearTimeout(tideTimer);
        if (el.bossBannerTitle) {
          const bName = payload?.bossName || '黄金双髻鲨王';
          const bMult = payload?.bossMultiplier || 250;
          el.bossBannerTitle.textContent = `高能预警 · ${bMult}倍 ${bName} 降临海域！`;
        }
        el.bannerBoss.classList.remove('hidden');
        clearTimeout(bossTimer);
        bossTimer = setTimeout(() => el.bannerBoss.classList.add('hidden'), 3200);
      } else if (type === 'tide') {
        el.bannerBoss.classList.add('hidden');
        clearTimeout(bossTimer);
        el.tideTitle.textContent = payload.title;
        el.tideSub.textContent = payload.sub;
        el.bannerTide.classList.remove('hidden');
        clearTimeout(tideTimer);
        tideTimer = setTimeout(() => el.bannerTide.classList.add('hidden'), 3000);
      } else if (type === 'megawin') {
        el.megawinTag.textContent = payload.tag;
        el.megawinFish.textContent = payload.fishName;
        el.megawinWheel.classList.remove('hidden');
        animateMegaWinNumber(payload.coins);
        if (el.jackpotCard) {
          jackpotAmount += Math.max(500, Math.round((payload.coins || 0) * 0.25));
          el.jackpotNum.textContent = jackpotAmount.toLocaleString();
          el.jackpotCard.classList.add('jackpot-hit');
          setTimeout(() => el.jackpotCard.classList.remove('jackpot-hit'), 900);
        }
        clearTimeout(megaTimer);
        megaTimer = setTimeout(() => el.megawinWheel.classList.add('hidden'), 2600);
      } else if (type === 'vaultBounce') {
        el.coinPanel.classList.add('coin-bounce');
        clearTimeout(bounceTimer);
        bounceTimer = setTimeout(() => el.coinPanel.classList.remove('coin-bounce'), 130);
      }
    }
  }
});

// ==================== 全屏 3D 主大厅交互、云端排行与每日签到 ====================
function refreshLobbyProfileView(dailyClaimed = false) {
  el.inputNickname.value = profile.data.nickname;
  el.lobbyCoins.textContent = profile.data.coins.toLocaleString();
  el.lobbyLv.textContent = `Lv.${profile.data.level}`;
  if (el.lobbyCloudId) el.lobbyCloudId.textContent = profile.playerId;
  if (el.btnDailyBonus) {
    el.btnDailyBonus.disabled = Boolean(dailyClaimed);
    el.btnDailyBonus.querySelector('span').textContent = dailyClaimed ? '今日已签到' : '每日领金 +1万';
    el.btnDailyBonus.classList.toggle('claimed', Boolean(dailyClaimed));
  }
}
refreshLobbyProfileView(false);

function getAuthProfilePayload() {
  const nick = profile.setNickname(el.inputNickname.value);
  return {
    playerId: profile.playerId,
    nickname: nick,
    coins: profile.data.coins,
    level: profile.data.level,
    xp: profile.data.xp
  };
}

function renderGrandLobbyState(msg) {
  const rooms = msg.rooms || [];
  renderPublicRooms(rooms);

  // 更新 3 大精选常驻场次的实时在线人数
  for (const code of ['8888', '6666', '9999']) {
    const popEl = document.getElementById(`arena-pop-${code}`);
    if (!popEl) continue;
    const found = rooms.find((r) => r.roomCode === code);
    const cnt = found ? found.playerCount : 0;
    const max = found ? found.maxPlayers : 6;
    popEl.textContent = `${cnt} / ${max} 人`;
    popEl.classList.toggle('hot', cnt > 0);
  }

  if (el.lobbyOnlineCount && typeof msg.totalOnline === 'number') {
    el.lobbyOnlineCount.textContent = `全服在线 ${msg.totalOnline} 人 · ${rooms.length} 间开放`;
  }

  if (msg.storage && el.lobbyStorageBadge && el.lobbyStorageText) {
    const isGitHub = msg.storage.mode === 'github';
    el.lobbyStorageBadge.classList.toggle('cloud-github', isGitHub);
    el.lobbyStorageText.textContent = isGitHub
      ? `GitHub 云存档 · ${msg.storage.repo}`
      : `本地持久化 (${msg.storage.profilesCount || 0} 档案 · 支持接入 GitHub)`;
  }

  if (msg.profile) {
    profile.applyCloudProfile(msg.profile, false);
    refreshLobbyProfileView(msg.profile.dailyClaimed);
  }

  if (Array.isArray(msg.leaderboard)) {
    renderGlobalLeaderboard(msg.leaderboard);
  }
}

function renderGlobalLeaderboard(list) {
  if (!el.lobbyLeaderboard) return;
  el.lobbyLeaderboard.innerHTML = '';
  if (!list.length) {
    el.lobbyLeaderboard.innerHTML = '<div class="lb-empty">暂无上榜船长，快进场赢取第一桶金！</div>';
    return;
  }
  list.forEach((p, idx) => {
    const row = document.createElement('div');
    const isMe = p.playerId === profile.playerId;
    row.className = `lb-row${isMe ? ' is-me' : ''}${idx < 3 ? ` top-${idx + 1}` : ''}`;
    const rankNum = idx + 1;
    row.innerHTML = `
      <span class="lb-rank">${rankNum}</span>
      <div class="lb-user">
        <strong>${p.nickname}${isMe ? ' (我)' : ''}</strong>
        <span>Lv.${p.level || 1} · 累计捕获 ${(p.totalCaught || 0).toLocaleString()}</span>
      </div>
      <strong class="lb-coins">${(p.coins || 0).toLocaleString()}</strong>
    `;
    el.lobbyLeaderboard.appendChild(row);
  });
}

function renderPublicRooms(rooms) {
  el.publicRoomsList.innerHTML = '';
  const customOrAll = rooms.length ? rooms : [];
  if (!customOrAll.length) {
    el.publicRoomsList.innerHTML = '<div class="room-item"><span>暂无公开房间，点击右侧一键创建！</span></div>';
    return;
  }
  for (const r of customOrAll) {
    const row = document.createElement('div');
    row.className = 'room-item';
    const modeTag = r.lootMode === 'coop' ? '合作分红' : '街机抢鱼';
    row.innerHTML = `
      <div class="room-item-meta">
        <strong>[${r.roomCode}] ${r.roomName}</strong>
        <span>在线 ${r.playerCount}/${r.maxPlayers} 人 · ${modeTag} · ${r.recommendedRange || '10~1000炮'}</span>
      </div>
      <button class="mini-pill-btn">入座</button>
    `;
    row.querySelector('button').addEventListener('click', () => {
      audio.unlock();
      socket.joinRoom({
        ...getAuthProfilePayload(),
        roomCode: r.roomCode
      });
    });
    el.publicRoomsList.appendChild(row);
  }
}

// 绑定 3 大精选 3D 渔场卡片一键出战
document.querySelectorAll('[data-join-code]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    const code = btn.getAttribute('data-join-code');
    socket.joinRoom({ ...getAuthProfilePayload(), roomCode: code });
  });
});
document.querySelectorAll('.arena-card[data-arena-code]').forEach((card) => {
  card.addEventListener('click', () => {
    audio.unlock();
    const code = card.getAttribute('data-arena-code');
    socket.joinRoom({ ...getAuthProfilePayload(), roomCode: code });
  });
});

// 每日签到领 10,000 金币（服务端校验并写入 GitHub/本地存档）
el.btnDailyBonus?.addEventListener('click', () => {
  audio.unlock();
  socket.send({ type: 'claim_daily', ...getAuthProfilePayload() });
});

el.btnLobbyPokedex?.addEventListener('click', () => {
  audio.unlock();
  togglePokedex();
});

el.btnCopyCloudId?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(profile.playerId);
    showLobbyToast(`已复制云存档码 ${profile.playerId}，换设备粘贴即可同步历史金币！`);
  } catch {
    showLobbyToast(`我的云存档码：${profile.playerId}`);
  }
});

el.btnRestoreCloud?.addEventListener('click', () => {
  const code = (el.inputRestoreId?.value || '').trim();
  if (!code) return;
  el.lobbyError.classList.add('hidden');
  socket.send({ type: 'restore_profile', targetPlayerId: code });
});

document.querySelectorAll('input[name="create-loot-mode"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    const val = document.querySelector('input[name="create-loot-mode"]:checked')?.value;
    el.cardModeSteal.classList.toggle('selected', val === 'steal');
    el.cardModeCoop.classList.toggle('selected', val === 'coop');
  });
});

el.btnJoinCode.addEventListener('click', () => {
  audio.unlock();
  const code = el.inputRoomCode.value.trim();
  if (!code) {
    el.lobbyError.textContent = '请输入 4 位好友房间号';
    el.lobbyError.classList.remove('hidden');
    return;
  }
  socket.joinRoom({ ...getAuthProfilePayload(), roomCode: code });
});

el.btnQuickJoin.addEventListener('click', () => {
  audio.unlock();
  socket.joinRoom({ ...getAuthProfilePayload(), quickJoin: true });
});

el.btnRefreshRooms.addEventListener('click', () =>
  socket.send({ type: 'get_lobby_state', ...getAuthProfilePayload() })
);

el.btnCreateRoom.addEventListener('click', () => {
  audio.unlock();
  const lootMode = document.querySelector('input[name="create-loot-mode"]:checked')?.value || 'steal';
  socket.createRoom({
    ...getAuthProfilePayload(),
    roomName: el.inputRoomName.value.trim(),
    isPublic: el.inputRoomPublic.checked,
    lootMode
  });
});

// 点击游戏内「大厅」按钮：安全退出当前房间释放炮位，并切回全屏 3D 主大厅刷新最新榜单
el.btnOpenLobby.addEventListener('click', () => {
  game.leaveRoomToLobby();
  el.panelTheme.classList.add('hidden');
  el.panelRank.classList.add('hidden');
  el.panelEmotes.classList.add('hidden');
  el.bannerBoss.classList.add('hidden');
  el.bannerTide.classList.add('hidden');
  el.bossHpBar.classList.add('hidden');
  el.eventStatusBar.classList.add('hidden');
  el.megawinWheel.classList.add('hidden');
  switchView('lobby');
  refreshLobbyProfileView();
  socket.send({ type: 'get_lobby_state', ...getAuthProfilePayload() });
});

el.btnCloseLobby.addEventListener('click', () => {
  if (game.inRoom) switchView('game');
});

// 点击房号本身也可直接复制 4 位房号
el.roomCode.style.cursor = 'pointer';
el.roomCode.title = '点击复制 4 位房间号';
el.roomCode.addEventListener('click', async () => {
  if (!game.roomCode) return;
  try {
    await navigator.clipboard.writeText(game.roomCode);
    showToast(`已复制房号 ${game.roomCode}`);
  } catch {}
});

// 一键复制邀请链接
el.btnCopyInvite.addEventListener('click', async () => {
  if (!game.roomCode) return;
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${game.roomCode}`;
  try {
    await navigator.clipboard.writeText(inviteUrl);
    showToast(`✅ 已复制好友邀请链接（房号 ${game.roomCode}），发给朋友点开即同桌！`);
  } catch {
    showToast(`🔗 房间号 ${game.roomCode} · 分享当前浏览器地址栏链接即可邀请好友！`);
  }
});

// 顶部实时切换「街机抢鱼 ⇄ 合作分红」开关
el.btnLootSwitch.addEventListener('click', () => {
  audio.unlock();
  game.toggleLootMode();
});

// ==================== 排行榜与快捷互动喊话 ====================
function renderRankList(seats, hostId) {
  const active = seats
    .filter(Boolean)
    .sort((a, b) => (b.coins || 0) - (a.coins || 0));
  el.rankCount.textContent = `${active.length} / 6 人在线`;
  el.rankList.innerHTML = '';

  active.forEach((p, idx) => {
    const row = document.createElement('div');
    const isMe = p.playerId === profile.playerId;
    row.className = `rank-row${isMe ? ' is-me' : ''}`;
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
    const crown = p.playerId === hostId ? '👑' : '';
    const seatTag = SEAT_LAYOUTS[p.seatIndex]?.name.split('·')[0] || '';
    row.innerHTML = `
      <span>${medal} ${crown}${p.nickname} <small style="color:#7dd3fc">(${seatTag})</small></span>
      <strong style="color:#fde047">🪙 ${(p.coins || 0).toLocaleString()}</strong>
    `;
    el.rankList.appendChild(row);
  });
}

el.btnRank.addEventListener('click', () => {
  el.panelTheme.classList.add('hidden');
  el.panelRank.classList.toggle('hidden');
  if (!el.panelRank.classList.contains('hidden')) {
    renderRankList(game.seats, game.hostPlayerId);
  }
});

// ==================== 4 套画风主题实时切换 ====================
function applyTheme(themeId, notify = false) {
  const valid = OCEAN_THEMES[themeId] ? themeId : 'classic';
  document.body.dataset.theme = valid;
  game.oceanRenderer.setTheme(valid);
  profile.setTheme(valid);
  renderThemeOptions(valid);
  if (notify) {
    showToast(`已切换画风：${OCEAN_THEMES[valid].name}`);
  }
}

function renderThemeOptions(activeId) {
  el.themeList.innerHTML = '';
  for (const theme of Object.values(OCEAN_THEMES)) {
    const btn = document.createElement('button');
    btn.className = `theme-option-btn${theme.id === activeId ? ' active' : ''}`;
    btn.dataset.themeId = theme.id;
    btn.innerHTML = `<strong>${theme.name}${theme.id === activeId ? ' · 当前' : ''}</strong><span>${theme.desc}</span>`;
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playCannonSwitch();
      applyTheme(theme.id, true);
      el.panelTheme.classList.add('hidden');
    });
    el.themeList.appendChild(btn);
  }
}

el.btnTheme.addEventListener('click', () => {
  el.panelRank.classList.add('hidden');
  el.panelTheme.classList.toggle('hidden');
  if (!el.panelTheme.classList.contains('hidden')) {
    renderThemeOptions(profile.data.themeId || 'classic');
  }
});

// 初始化应用上次保存的画风
applyTheme(profile.data.themeId || 'classic', false);

for (const text of QUICK_EMOTES) {
  const b = document.createElement('button');
  b.className = 'emote-item-btn';
  b.textContent = text;
  b.addEventListener('click', () => {
    game.sendEmote(text);
    el.panelEmotes.classList.add('hidden');
  });
  el.emoteGrid.appendChild(b);
}

el.btnEmoteToggle.addEventListener('click', () => {
  el.panelEmotes.classList.toggle('hidden');
});

// ==================== 画布射击、炮倍与技能绑定 ====================
el.canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  el.panelTheme.classList.add('hidden');
  el.panelRank.classList.add('hidden');
  el.panelEmotes.classList.add('hidden');
  if (!el.modalLobby.classList.contains('hidden') || !el.modalPokedex.classList.contains('hidden')) return;
  game.handlePointerDownClient(e.clientX, e.clientY);
});

window.addEventListener('pointermove', (e) => {
  game.handleAimClient(e.clientX, e.clientY);
});
window.addEventListener('pointerup', () => game.handlePointerUp());
window.addEventListener('pointercancel', () => game.handlePointerUp());
window.addEventListener('resize', () => game.resize(window.innerWidth, window.innerHeight));

// 切出浏览器标签页再切回时自动拉齐房间状态并清空残留旧子弹，防止长时间后台切回出现画面跳变
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && game.inRoom && game.roomCode) {
    game.bullets.clear();
    game.nets.length = 0;
    socket.joinRoom({ ...getAuthProfilePayload(), roomCode: game.roomCode });
  }
});

el.canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    game.stepTier(e.deltaY < 0 ? 1 : -1);
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  if (document.activeElement?.tagName === 'INPUT') return;
  if (e.code === 'KeyB') {
    togglePokedex();
    return;
  }
  if (!el.modalLobby.classList.contains('hidden') || !el.modalPokedex.classList.contains('hidden')) return;

  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.replace('Digit', ''));
    if (n >= 1 && n <= 7) game.setTier(n - 1);
  } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
    game.stepTier(-1);
  } else if (e.code === 'Equal' || e.code === 'NumpadAdd') {
    game.stepTier(1);
  } else if (e.code === 'Space') {
    e.preventDefault();
    game.fireSuperLaser();
  } else if (e.code === 'KeyQ') {
    game.activateSkill('freeze');
  } else if (e.code === 'KeyW') {
    game.activateSkill('lock');
  } else if (e.code === 'KeyE') {
    game.activateSkill('frenzy');
  } else if (e.code === 'KeyA') {
    game.toggleAutoFire();
  } else if (e.code === 'KeyM') {
    const m = audio.toggleMute();
    profile.setMuted(m);
    renderSoundIcon(m);
  }
});

el.btnCannonDown.addEventListener('click', () => game.stepTier(-1));
el.btnCannonUp.addEventListener('click', () => game.stepTier(1));
el.btnAutoFire.addEventListener('click', () => game.toggleAutoFire());
el.btnLaser.addEventListener('click', () => game.toggleArmLaser());

el.skillBtns.freeze.addEventListener('click', () => game.activateSkill('freeze'));
el.skillBtns.lock.addEventListener('click', () => game.activateSkill('lock'));
el.skillBtns.frenzy.addEventListener('click', () => game.activateSkill('frenzy'));

el.btnRandomEvent.addEventListener('click', () => {
  audio.unlock();
  game.triggerRandomEvent();
});
el.btnSpawnTide.addEventListener('click', () => game.summonTide());
el.btnSpawnBoss.addEventListener('click', () => game.summonBoss());

el.btnSound.addEventListener('click', () => {
  const m = audio.toggleMute();
  profile.setMuted(m);
  renderSoundIcon(m);
});

// ==================== 3D 海洋图鉴弹窗 ====================
function renderPokedex() {
  const d = profile.data;
  el.statTotalCaught.textContent = d.totalCaught.toLocaleString();
  el.statTotalEarned.textContent = d.totalEarned.toLocaleString();
  el.statBestWin.textContent = d.bestSingleWin.toLocaleString();
  const unlocked = FISH_CATALOG.filter((f) => (d.fishStats[f.id]?.caught || 0) > 0).length;
  el.statUnlocked.textContent = `${unlocked} / ${FISH_CATALOG.length}`;

  el.pokedexGrid.innerHTML = '';
  const tasks = [];
  for (const spec of FISH_CATALOG) {
    const rec = d.fishStats[spec.id] || { caught: 0, gold: 0 };
    const card = document.createElement('div');
    const tierClass = spec.tier === 'boss' ? ' boss-card' : spec.isMeshAnimated ? ' mythic-card' : '';
    card.className = `fish-card${tierClass}`;
    const cv = document.createElement('canvas');
    cv.className = 'fish-preview-canvas';
    card.innerHTML = `
      <div class="fish-card-head">
        <strong>${spec.name}</strong>
        <div style="display:flex;align-items:center;gap:5px;">
          <button class="arcade-mini-btn sound-try-btn" title="试听${spec.name}专属音效">试听</button>
          <span class="mult-badge">${spec.multiplier} 倍</span>
        </div>
      </div>
      <p class="fish-desc">${spec.description}</p>
      <div class="fish-caught-bar"><span>捕获: <strong>${rec.caught}</strong></span><span>赢金: <strong>${rec.gold.toLocaleString()}</strong></span></div>
    `;
    card.querySelector('.sound-try-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      audio.playCreatureSound(spec.id, 'capture');
      audio.speakCreatureVoice(spec.id, 'capture', true);
    });
    card.prepend(cv);
    el.pokedexGrid.appendChild(card);
    tasks.push({ cv, spec });
  }
  requestAnimationFrame(() => {
    for (const t of tasks) game.fishRenderer.renderPreview(t.cv, t.spec);
  });
}

function togglePokedex() {
  const opening = el.modalPokedex.classList.contains('hidden');
  el.modalPokedex.classList.toggle('hidden', !opening);
  if (opening) renderPokedex();
}

el.btnPokedex.addEventListener('click', togglePokedex);
el.btnClosePokedex.addEventListener('click', () => el.modalPokedex.classList.add('hidden'));
el.btnResetSave.addEventListener('click', () => {
  profile.resetHistory();
  renderPokedex();
});

// ==================== 启动加载与 URL 邀请房号自动填充 ====================
(async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const invitedRoom = params.get('room');
  if (invitedRoom) {
    const cleanCode = invitedRoom.trim();
    el.inputRoomCode.value = cleanCode;
    el.lobbyInviteBanner.textContent = `已识别好友邀请链接（房号 ${cleanCode}），确认昵称后点击「按房号入座」即可直接同桌开炮！`;
    el.lobbyInviteBanner.classList.remove('hidden');
  }

  renderSoundIcon(profile.data.muted);
  await assets.loadAll();
  game.start();
  socket.connect();
})();
