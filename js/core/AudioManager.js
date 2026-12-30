/**
 * 原版线下电玩城《捕鱼达人 / 千炮捕鱼》真实母带音频引擎
 * 100% 使用从经典街机捕鱼资源中加载的真实录音 WAV/MP3（BGM、发炮、离子炮、换炮、撒网、金币哗啦、核弹爆炸、鱼潮浪花，以及全套原版搞笑角色真人配音），
 * 彻底告别机械振荡器与机械 TTS！
 */
const AUDIO_MANIFEST = {
  bgm: './assets/audio/bgm_main.mp3',
  shoot: './assets/audio/shoot.wav',
  shoot_ion: './assets/audio/shoot_ion.wav',
  net: './assets/audio/net.wav',
  net_ion: './assets/audio/net_ion.wav',
  cannon_switch: './assets/audio/cannon_switch.wav',
  bomb: './assets/audio/bomb.wav',
  coin: './assets/audio/coin.wav',
  coin_drop: './assets/audio/coin_drop.mp3',
  score_01: './assets/audio/score_01.wav',
  score_02: './assets/audio/score_02.wav',
  score_03: './assets/audio/score_03.wav',
  silver_coin: './assets/audio/silver_coin.wav',
  small_catch: './assets/audio/small_catch.wav',
  score_up: './assets/audio/score_up.wav',
  bigwin: './assets/audio/bigwin.wav',
  skill: './assets/audio/skill.wav',
  tide_wave: './assets/audio/tide_wave.wav',

  // 17 条原版街机捕鱼动物角色真人搞笑配音
  voice_turtle_1: './assets/audio/voice_turtle_1.wav',
  voice_turtle_2: './assets/audio/voice_turtle_2.wav',
  voice_angler_1: './assets/audio/voice_angler_1.wav',
  voice_angler_2: './assets/audio/voice_angler_2.wav',
  voice_manta_1: './assets/audio/voice_manta_1.wav',
  voice_manta_2: './assets/audio/voice_manta_2.wav',
  voice_tuna_1: './assets/audio/voice_tuna_1.wav',
  voice_tuna_2: './assets/audio/voice_tuna_2.wav',
  voice_blueshark_1: './assets/audio/voice_blueshark_1.wav',
  voice_blueshark_2: './assets/audio/voice_blueshark_2.wav',
  voice_blueshark_3: './assets/audio/voice_blueshark_3.wav',
  voice_silvershark_1: './assets/audio/voice_silvershark_1.wav',
  voice_silvershark_2: './assets/audio/voice_silvershark_2.wav',
  voice_tigershark_1: './assets/audio/voice_tigershark_1.wav',
  voice_tigershark_2: './assets/audio/voice_tigershark_2.wav',
  voice_goldshark_1: './assets/audio/voice_goldshark_1.wav',
  voice_goldshark_2: './assets/audio/voice_goldshark_2.wav'
};

// 12 种海洋生物 -> 扩充后的原版多声道真人搞笑配音池 + 专属语速色彩 + 搞笑漫画台词
const CREATURE_AUDIO_MAP = {
  clownfish: {
    keys: ['voice_tuna_1', 'small_catch', 'score_01'],
    baseRate: 1.12,
    volume: 0.72,
    priority: 1,
    lines: ['哎呀妈呀！', '救命啊别抓我！', '我这么小也打！']
  },
  sardine: {
    keys: ['voice_tuna_2', 'silver_coin', 'score_01'],
    baseRate: 1.15,
    volume: 0.7,
    priority: 1,
    lines: ['兄弟们快跑！', '团灭啦！', '别网我呀！']
  },
  puffer: {
    keys: ['voice_angler_1', 'voice_tuna_1', 'score_03'],
    baseRate: 1.08,
    volume: 0.88,
    priority: 2,
    hitLines: ['你才胖！', '气死我啦！', '别扎我！'],
    lines: ['气太多要炸啦！', '嘶，我怎么瘪了！', '膨胀的代价啊！']
  },
  angelfish: {
    keys: ['voice_tuna_2', 'voice_manta_1', 'score_02'],
    baseRate: 1.08,
    volume: 0.82,
    priority: 2,
    lines: ['人家可是仙女！', '不要打脸啊！', '我的美貌没了！']
  },
  turtle: {
    keys: ['voice_turtle_1', 'voice_turtle_2'],
    baseRate: 0.98,
    volume: 0.95,
    priority: 3,
    lines: ['缩头真是一刀啊！', '我翻车啦！', '老子的王八之气没了！']
  },
  angler: {
    keys: ['voice_angler_1', 'voice_angler_2', 'score_03'],
    baseRate: 1.0,
    volume: 0.94,
    priority: 3,
    lines: ['谁关我灯了！', '停电啦看不见！', '别抢我小灯泡！']
  },
  manta: {
    keys: ['voice_manta_1', 'voice_manta_2'],
    baseRate: 0.98,
    volume: 0.96,
    priority: 4,
    lines: ['我飞不动啦！', '大哥轻点打！', '翅膀打折了！']
  },
  jellyfish: {
    keys: ['voice_silvershark_1', 'voice_silvershark_2', 'voice_angler_2'],
    baseRate: 1.05,
    volume: 0.96,
    priority: 4,
    lines: ['触电啦麻了麻了！', '全屏放电带走你们！', '滋滋滋电死啦！']
  },
  bombcrab: {
    keys: ['voice_tigershark_1', 'voice_tigershark_2', 'voice_blueshark_3'],
    baseRate: 0.96,
    volume: 1.0,
    priority: 5,
    lines: ['谁卸我大钳子！', '横着走也挨打！', '同归于尽吧！']
  },
  swordfish: {
    keys: ['voice_blueshark_1', 'voice_blueshark_2', 'voice_blueshark_3'],
    baseRate: 1.02,
    volume: 0.96,
    priority: 4,
    lines: ['我的宝剑断啦！', '少侠饶命！', '跑太快撞网上了！']
  },
  goldshark: {
    keys: ['voice_silvershark_1', 'voice_silvershark_2', 'voice_tigershark_2'],
    baseRate: 0.95,
    volume: 1.0,
    priority: 6,
    lines: ['大哥别开炮，自己人！', '啊啊啊我的鱼翅！', '把我做成蒜蓉的吧！']
  },
  dragonboss: {
    keys: ['voice_goldshark_1', 'voice_goldshark_2'],
    baseRate: 0.88,
    volume: 1.0,
    priority: 7,
    spawnLines: ['本鲨王驾到，谁敢放肆！', '颤抖吧，黄金巨鲨王来了！'],
    lines: ['啊！我好恨呐，金币全吐出来啦！', '这炮太狠了，我认输！']
  },
  mermaid: {
    keys: ['voice_manta_1', 'voice_manta_2', 'score_02'],
    baseRate: 1.14,
    volume: 0.96,
    priority: 6,
    lines: ['深海祝福赐予你！', '技能瞬间冷却完毕！']
  },
  goldtoad: {
    keys: ['voice_turtle_1', 'voice_turtle_2', 'score_03'],
    baseRate: 0.92,
    volume: 1.0,
    priority: 6,
    lines: ['金蟾吐宝，暴击翻倍！', '满嘴金币全送你啦！']
  },
  kraken: {
    keys: ['voice_tigershark_1', 'voice_tigershark_2', 'voice_blueshark_3'],
    baseRate: 0.86,
    volume: 1.0,
    priority: 7,
    lines: ['深渊黑洞吞噬一切！', '触手全被网住啦！']
  },
  shenlong: {
    keys: ['voice_goldshark_2', 'voice_goldshark_1'],
    baseRate: 0.8,
    volume: 1.0,
    priority: 8,
    spawnLines: ['东海黄金神龙降临！', '祥瑞神龙赐福全房！'],
    lines: ['神龙献瑞，300倍至尊爆金！', '真龙宝藏全归你了！']
  }
};

export class AudioManager {
  constructor(initialMuted = false) {
    this.muted = initialMuted;
    this.ctx = null;
    this.masterBus = null;
    this.buffers = new Map();
    this.loading = new Map();
    this.bgmAudio = null;
    this.unlocked = false;

    this.lastShootAt = 0;
    this.lastNetAt = 0;
    this.lastCoinAt = 0;
    this.lastBigWinAt = 0;
    this.lastVoiceAt = 0;
    this.lastVoicePriority = 0;
    this.activeVoiceSource = null;
    this.activeBigWinSource = null;
    this.activeCoinLongSource = null;

    // 启动即预加载核心高频音效
    this._setupBgmElement();
  }

  _setupBgmElement() {
    if (typeof Audio === 'undefined') return;
    const bgm = new Audio(AUDIO_MANIFEST.bgm);
    bgm.loop = true;
    bgm.volume = 0.24;
    bgm.preload = 'auto';
    this.bgmAudio = bgm;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
          // 接入总总线动态防破音压缩器，6 人同时 1000 炮狂暴连射也浑厚不刺耳
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.setValueAtTime(-14, this.ctx.currentTime);
          comp.knee.setValueAtTime(18, this.ctx.currentTime);
          comp.ratio.setValueAtTime(6, this.ctx.currentTime);
          comp.attack.setValueAtTime(0.004, this.ctx.currentTime);
          comp.release.setValueAtTime(0.16, this.ctx.currentTime);
          comp.connect(this.ctx.destination);
          this.masterBus = comp;
        } catch {}
      }
    }

    if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }

    if (!this.unlocked) {
      this.unlocked = true;
      this._preloadAllBuffers();
    }

    if (this.bgmAudio && !this.muted && this.bgmAudio.paused) {
      this.bgmAudio.play().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.bgmAudio) {
      if (this.muted) {
        this.bgmAudio.pause();
      } else {
        this.unlock();
        this.bgmAudio.play().catch(() => {});
      }
    }
    if (this.muted) {
      for (const s of [this.activeVoiceSource, this.activeBigWinSource, this.activeCoinLongSource]) {
        if (s) {
          try { s.stop(); } catch {}
        }
      }
      this.activeVoiceSource = null;
      this.activeBigWinSource = null;
      this.activeCoinLongSource = null;
    }
    return this.muted;
  }

  _preloadAllBuffers() {
    for (const [key, url] of Object.entries(AUDIO_MANIFEST)) {
      if (key === 'bgm') continue;
      this._loadBuffer(key, url);
    }
  }

  async _loadBuffer(key, url) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    if (this.loading.has(key)) return this.loading.get(key);

    const task = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => {
        if (!this.ctx) return null;
        return this.ctx.decodeAudioData(arr);
      })
      .then((decoded) => {
        if (decoded) this.buffers.set(key, decoded);
        return decoded;
      })
      .catch(() => null);

    this.loading.set(key, task);
    return task;
  }

  _playBuffer(key, { volume = 0.75, rate = 1.0, isVoice = false, priority = 1, maxDuration = 0, channel = null } = {}) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(key);
    if (!buf) {
      if (AUDIO_MANIFEST[key]) this._loadBuffer(key, AUDIO_MANIFEST[key]);
      return;
    }

    try {
      if (isVoice && this.activeVoiceSource) {
        try { this.activeVoiceSource.stop(); } catch {}
        this.activeVoiceSource = null;
      }
      if (channel === 'bigwin' && this.activeBigWinSource) {
        try { this.activeBigWinSource.stop(); } catch {}
        this.activeBigWinSource = null;
      }
      if (channel === 'coinLong' && this.activeCoinLongSource) {
        try { this.activeCoinLongSource.stop(); } catch {}
        this.activeCoinLongSource = null;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;

      const now = this.ctx.currentTime;
      const gain = this.ctx.createGain();
      const targetVol = Math.max(0, Math.min(1.5, volume));
      gain.gain.setValueAtTime(targetVol, now);

      // 若限制最大时长，尾部 0.25s 自然平滑淡出，绝不生硬截断也不无限拖尾
      if (maxDuration > 0.3) {
        gain.gain.setValueAtTime(targetVol, now + maxDuration - 0.25);
        gain.gain.exponentialRampToValueAtTime(0.001, now + maxDuration);
      }

      src.connect(gain);
      gain.connect(this.masterBus || this.ctx.destination);
      src.start(now);
      if (maxDuration > 0.3) {
        src.stop(now + maxDuration + 0.02);
      }

      if (isVoice) {
        this.activeVoiceSource = src;
        this.lastVoicePriority = priority;
        src.onended = () => {
          if (this.activeVoiceSource === src) {
            this.activeVoiceSource = null;
            this.lastVoicePriority = 0;
          }
        };
      } else if (channel === 'bigwin') {
        this.activeBigWinSource = src;
        src.onended = () => {
          if (this.activeBigWinSource === src) this.activeBigWinSource = null;
        };
      } else if (channel === 'coinLong') {
        this.activeCoinLongSource = src;
        src.onended = () => {
          if (this.activeCoinLongSource === src) this.activeCoinLongSource = null;
        };
      }
    } catch {}
  }

  playShoot(tierLevel = 1, frenzy = false) {
    const now = performance.now();
    if (now - this.lastShootAt < 55) return;
    this.lastShootAt = now;

    const key = frenzy || tierLevel >= 5 ? 'shoot_ion' : 'shoot';
    const rate = 0.96 + (tierLevel - 1) * 0.025 + (Math.random() - 0.5) * 0.04;
    this._playBuffer(key, { volume: frenzy ? 0.52 : 0.48, rate });
  }

  playCannonSwitch() {
    this._playBuffer('cannon_switch', { volume: 0.65 });
  }

  playNetHit() {
    const now = performance.now();
    if (now - this.lastNetAt < 65) return;
    this.lastNetAt = now;
    this._playBuffer('net', { volume: 0.45, rate: 0.95 + Math.random() * 0.12 });
  }

  playCoin(comboCount = 1) {
    const now = performance.now();
    // 改用短促清脆的 coin_drop.mp3（约 0.25s）+ 单通道防叠音，彻底消除最后一批金币飞完后长拖尾一直响的问题
    if (now - this.lastCoinAt < 140) return;
    this.lastCoinAt = now;
    const rate = Math.min(1.18, 0.98 + Math.min(8, comboCount - 1) * 0.02);
    this._playBuffer('coin_drop', { volume: 0.62, rate, channel: 'coinLong' });
  }

  /**
   * 播放原版街机动物角色真人搞笑录音，并返回对应搞笑漫画台词
   */
  playCreatureSound(specId, event = 'capture') {
    const cfg = CREATURE_AUDIO_MAP[specId];
    if (!cfg) return;

    const now = performance.now();
    const minCd = cfg.priority >= 5 ? 260 : cfg.priority >= 3 ? 650 : 950;
    if (now - this.lastVoiceAt < minCd && cfg.priority <= this.lastVoicePriority) {
      return;
    }

    const key = cfg.keys[Math.floor(Math.random() * cfg.keys.length)];
    const rate = (cfg.baseRate || 1.0) + (Math.random() - 0.5) * 0.08;
    this.lastVoiceAt = now;
    this._playBuffer(key, {
      volume: cfg.volume,
      rate,
      isVoice: cfg.priority >= 2,
      priority: cfg.priority
    });
  }

  /**
   * 返回对应的搞笑台词文本供画面弹出漫画对话气泡（不再使用机械浏览器朗读）
   */
  speakCreatureVoice(specId, event = 'capture', force = false) {
    const cfg = CREATURE_AUDIO_MAP[specId];
    if (!cfg) return null;
    if (force) {
      const key = cfg.keys[Math.floor(Math.random() * cfg.keys.length)];
      this._playBuffer(key, {
        volume: cfg.volume,
        rate: specId === 'dragonboss' ? 0.86 : 1.0,
        isVoice: true,
        priority: cfg.priority
      });
    }
    const pool =
      event === 'hit' && cfg.hitLines
        ? cfg.hitLines
        : event === 'spawn' && cfg.spawnLines
          ? cfg.spawnLines
          : cfg.lines;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  speakFunnyVoice(text) {
    return text;
  }

  playLaser() {
    this._playBuffer('shoot_ion', { volume: 0.92, rate: 0.78 });
    setTimeout(() => this._playBuffer('net_ion', { volume: 0.82, rate: 0.9 }), 180);
  }

  playBigWin() {
    const now = performance.now();
    if (now - this.lastBigWinAt < 1800) return;
    this.lastBigWinAt = now;
    this._playBuffer('bigwin', { volume: 0.85, channel: 'bigwin' });
  }

  playSkill() {
    this._playBuffer('skill', { volume: 0.82 });
  }

  playLightning() {
    this._playBuffer('net_ion', { volume: 0.88, rate: 1.1 });
  }

  playExplosion() {
    this._playBuffer('bomb', { volume: 0.95 });
  }

  playBossAlert() {
    this._playBuffer('voice_goldshark_2', { volume: 1.0, rate: 0.84, isVoice: true, priority: 7 });
  }

  playTideWave() {
    this._playBuffer('tide_wave', { volume: 0.88 });
  }

  playLevelUp() {
    // 改用短促清脆的原版上分提示音，不再误用长奖励音乐导致一直响
    this._playBuffer('score_up', { volume: 0.72 });
  }
}
