import { FISH_CATALOG } from '../../shared/fishCatalog.js';

export class AssetLoader {
  constructor() {
    this.images = new Map();
    this.shadows = new Map();
    this.sheetMeta = {};
    this.ready = false;
  }

  async loadAll() {
    const manifest = [
      ['bg_coral', './assets/bg/coral_reef.png'],
      ['bg_atlantis', './assets/bg/atlantis.jpg'],
      ['bg_reef_photo', './assets/bg/reef_photo.jpg'],
      ['bg_lagoon_photo', './assets/bg/lagoon_photo.jpg'],
      ['bg_sand_photo', './assets/bg/sand_photo.jpg'],
      ['turret_base', './assets/sprites/turret_base.png'],
      ['turret_barrel', './assets/sprites/turret_barrel.png'],
      ...FISH_CATALOG.map((f) => [`fish_${f.id}`, `./assets/sprites/${f.id}.png`]),
      ...FISH_CATALOG.filter((f) => !f.isMeshAnimated).map((f) => [`sheet_${f.id}`, `./assets/sprites/sheet_${f.id}.png`])
    ];

    const metaPromise = fetch('./assets/sprites/sheets_meta.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => {
        this.sheetMeta = m || {};
      })
      .catch(() => {});

    await Promise.all([
      metaPromise,
      ...manifest.map(([key, url]) =>
        this._loadImage(url)
          .then((img) => {
            this.images.set(key, img);
            if (key.startsWith('fish_')) {
              this.shadows.set(key, this._bakeSoftShadow(img));
            }
          })
          .catch((err) => {
            console.warn(`资源加载失败 ${url}:`, err);
          })
      )
    ]);

    this.ready = true;
  }

  get(key) {
    return this.images.get(key) || null;
  }

  getShadow(key) {
    return this.shadows.get(key) || null;
  }

  getSheetMeta(fishId) {
    return this.sheetMeta[fishId] || { frames: 8, cellW: 0, cellH: 0 };
  }

  _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  _bakeSoftShadow(img) {
    const pad = 18;
    const c = document.createElement('canvas');
    c.width = img.width + pad * 2;
    c.height = img.height + pad * 2;
    const ctx = c.getContext('2d');

    ctx.save();
    ctx.filter = 'brightness(0) blur(6px)';
    ctx.globalAlpha = 0.48;
    ctx.drawImage(img, pad, pad);
    ctx.restore();

    return c;
  }
}
