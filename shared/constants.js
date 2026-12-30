export const STAGE = {
  WIDTH: 1600,
  HEIGHT: 900
};

export const GAME_RULES = {
  MAX_PLAYERS: 6,
  DEFAULT_HISTORICAL_COINS: 20000,
  RELIEF_COINS: 5000,
  RELIEF_DELAY: 3.5,
  WAVE_INTERVAL: 75.0,
  BOSS_INTERVAL: 52.0,
  MAX_FISH_NORMAL: 56,
  MAX_BULLETS_PER_PLAYER: 64,
  LASER_MAX_ENERGY: 100,
  LASER_DURATION: 1.45,
  LASER_WIDTH: 118,
  COOP_KILLER_SHARE: 0.7,
  COOP_ASSIST_SHARE: 0.3
};

/**
 * 电玩城大型 6 人同桌机台标准炮位布局 (1600 x 900 逻辑桌面)
 */
export const SEAT_LAYOUTS = [
  { seatIndex: 0, x: 290, y: 786, row: 'bottom', defaultAngle: -Math.PI / 2, color: '#38bdf8', name: '1号位·左下' },
  { seatIndex: 1, x: 800, y: 774, row: 'bottom', defaultAngle: -Math.PI / 2, color: '#fbbf24', name: '2号位·中下' },
  { seatIndex: 2, x: 1310, y: 786, row: 'bottom', defaultAngle: -Math.PI / 2, color: '#34d399', name: '3号位·右下' },
  { seatIndex: 3, x: 290, y: 112, row: 'top', defaultAngle: Math.PI / 2, color: '#c084fc', name: '4号位·左上' },
  { seatIndex: 4, x: 800, y: 112, row: 'top', defaultAngle: Math.PI / 2, color: '#fb7185', name: '5号位·中上' },
  { seatIndex: 5, x: 1310, y: 112, row: 'top', defaultAngle: Math.PI / 2, color: '#22d3ee', name: '6号位·右上' }
];

/**
 * 烈焰千炮火力七档配置：射速拉满、高倍双发/三发齐射、巨型电浆爆网
 */
export const CANNON_TIERS = [
  {
    level: 1,
    cost: 10,
    shotsPerFire: 1,
    name: '10炮 疾风速射炮',
    barrels: 2,
    color: '#38bdf8',
    accent: '#e0f2fe',
    glow: '#0284c7',
    bulletSpeed: 940,
    bulletRadius: 8.5,
    netRadius: 76,
    fireInterval: 0.135,
    rateBonus: 1.04
  },
  {
    level: 2,
    cost: 20,
    shotsPerFire: 1,
    name: '20炮 苍穹离子炮',
    barrels: 2,
    color: '#22d3ee',
    accent: '#cffafe',
    glow: '#0891b2',
    bulletSpeed: 1000,
    bulletRadius: 9.5,
    netRadius: 86,
    fireInterval: 0.128,
    rateBonus: 1.08
  },
  {
    level: 3,
    cost: 50,
    shotsPerFire: 2,
    name: '50炮 双联狂潮炮',
    barrels: 2,
    color: '#34d399',
    accent: '#d1fae5',
    glow: '#059669',
    bulletSpeed: 1060,
    bulletRadius: 10,
    netRadius: 96,
    fireInterval: 0.122,
    rateBonus: 1.12
  },
  {
    level: 4,
    cost: 100,
    shotsPerFire: 2,
    name: '100炮 紫电裂空炮',
    barrels: 2,
    color: '#c084fc',
    accent: '#f3e8ff',
    glow: '#9333ea',
    bulletSpeed: 1120,
    bulletRadius: 11,
    netRadius: 108,
    fireInterval: 0.118,
    rateBonus: 1.16
  },
  {
    level: 5,
    cost: 200,
    shotsPerFire: 2,
    name: '200炮 烈焰轰鸣炮',
    barrels: 3,
    color: '#fb923c',
    accent: '#ffedd5',
    glow: '#ea580c',
    bulletSpeed: 1180,
    bulletRadius: 12,
    netRadius: 122,
    fireInterval: 0.112,
    rateBonus: 1.22
  },
  {
    level: 6,
    cost: 500,
    shotsPerFire: 3,
    name: '500炮 绯红三联重炮',
    barrels: 3,
    color: '#fb7185',
    accent: '#ffe4e6',
    glow: '#e11d48',
    bulletSpeed: 1250,
    bulletRadius: 13,
    netRadius: 138,
    fireInterval: 0.108,
    rateBonus: 1.28
  },
  {
    level: 7,
    cost: 1000,
    shotsPerFire: 3,
    name: '1000炮 至尊龙皇炮',
    barrels: 3,
    color: '#fbbf24',
    accent: '#fef9c3',
    glow: '#d97706',
    bulletSpeed: 1340,
    bulletRadius: 14.5,
    netRadius: 156,
    fireInterval: 0.1,
    rateBonus: 1.35
  }
];

export const SKILLS_CONFIG = {
  freeze: { id: 'freeze', name: '全屏冰冻', key: 'KeyQ', duration: 6.5, cooldown: 14.0 },
  lock: { id: 'lock', name: '精准锁定', key: 'KeyW', duration: 12.0, cooldown: 12.0 },
  frenzy: { id: 'frenzy', name: '狂暴弹幕', key: 'KeyE', duration: 9.0, cooldown: 14.0 }
};

export const QUICK_EMOTES = [
  '全员千炮集火黄金鲨王！',
  '快放冰冻别让它跑了！',
  '爆击了！！爽翻了！',
  '多谢老板铺垫我收了！',
  '满屏金币雨发大财！',
  '毁灭激光清场警告！'
];
