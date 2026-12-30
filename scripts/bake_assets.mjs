import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, 'raw_assets');
const SPRITE_DIR = path.join(ROOT, 'assets', 'sprites');
const BG_DIR = path.join(ROOT, 'assets', 'bg');

fs.mkdirSync(SPRITE_DIR, { recursive: true });
fs.mkdirSync(BG_DIR, { recursive: true });

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return mix(mix(a, b, ux), mix(c, d, ux), uy);
}

function fbm(x, y, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function distToSegment(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy || 1e-6;
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / l2);
  const qx = x0 + t * dx;
  const qy = y0 + t * dy;
  return { d: Math.hypot(px - qx, py - qy), t, qx, qy };
}

// ==================== 1. 精确漫水填充抠图 ====================
function extractRegionToTransparentPng(srcPng, x0, y0, x1, y1, outPath, { rotate90CW = false, bgThresh = 14 } = {}) {
  const w = x1 - x0;
  const h = y1 - y0;
  const sub = new PNG({ width: w, height: h });

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * srcPng.width + (x0 + x)) * 4;
      const di = (y * w + x) * 4;
      sub.data[di] = srcPng.data[si];
      sub.data[di + 1] = srcPng.data[si + 1];
      sub.data[di + 2] = srcPng.data[si + 2];
      sub.data[di + 3] = 255;
    }
  }

  const visited = new Uint8Array(w * h);
  const bgMask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0, qTail = 0;

  const isBg = (idx4) =>
    Math.max(sub.data[idx4], sub.data[idx4 + 1], sub.data[idx4 + 2]) <= bgThresh;

  const pushSeed = (x, y) => {
    const p = y * w + x;
    if (!visited[p] && isBg(p * 4)) {
      visited[p] = 1;
      bgMask[p] = 1;
      queue[qTail++] = p;
    }
  };

  for (let x = 0; x < w; x++) { pushSeed(x, 0); pushSeed(x, h - 1); }
  for (let y = 0; y < h; y++) { pushSeed(0, y); pushSeed(w - 1, y); }

  while (qHead < qTail) {
    const p = queue[qHead++];
    const px = p % w;
    const py = (p - px) / w;
    for (const [nx, ny] of [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]]) {
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const np = ny * w + nx;
      if (visited[np]) continue;
      visited[np] = 1;
      if (isBg(np * 4)) {
        bgMask[np] = 1;
        queue[qTail++] = np;
      }
    }
  }

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const di = p * 4;
      if (bgMask[p]) {
        sub.data[di + 3] = 0;
        continue;
      }
      const touchesBg =
        (x > 0 && bgMask[p - 1]) ||
        (x < w - 1 && bgMask[p + 1]) ||
        (y > 0 && bgMask[p - w]) ||
        (y < h - 1 && bgMask[p + w]);

      const r = sub.data[di], g = sub.data[di + 1], b = sub.data[di + 2];
      const maxC = Math.max(r, g, b);
      if (touchesBg && maxC < 58) {
        const alpha = clamp((maxC - 8) / 50);
        sub.data[di + 3] = Math.round(alpha * 255);
        if (alpha > 0.06) {
          sub.data[di] = Math.min(255, Math.round(r / alpha));
          sub.data[di + 1] = Math.min(255, Math.round(g / alpha));
          sub.data[di + 2] = Math.min(255, Math.round(b / alpha));
        }
      }
      if (sub.data[di + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const pad = 4;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;

  const outPng = rotate90CW ? new PNG({ width: ch, height: cw }) : new PNG({ width: cw, height: ch });
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const si = ((minY + y) * w + (minX + x)) * 4;
      const di = rotate90CW
        ? ((x * ch) + (ch - 1 - y)) * 4
        : (y * cw + x) * 4;
      outPng.data[di] = sub.data[si];
      outPng.data[di + 1] = sub.data[si + 1];
      outPng.data[di + 2] = sub.data[si + 2];
      outPng.data[di + 3] = sub.data[si + 3];
    }
  }

  fs.writeFileSync(outPath, PNG.sync.write(outPng));
  return outPng;
}

const turretSrc = PNG.sync.read(fs.readFileSync(path.join(RAW_DIR, 'turret.png')));
const tMid = Math.floor(turretSrc.width * 0.5);
const turretBasePng = extractRegionToTransparentPng(turretSrc, 0, 0, tMid, turretSrc.height, path.join(SPRITE_DIR, 'turret_base.png'), { bgThresh: 10 });
extractRegionToTransparentPng(turretSrc, tMid, 0, turretSrc.width, turretSrc.height, path.join(SPRITE_DIR, 'turret_barrel.png'), { rotate90CW: true, bgThresh: 12 });

const reefSrc = PNG.sync.read(fs.readFileSync(path.join(RAW_DIR, 'reef.png')));
const rmx = Math.floor(reefSrc.width * 0.5);
const rmy = Math.floor(reefSrc.height * 0.5);
extractRegionToTransparentPng(reefSrc, 0, 0, rmx, rmy, path.join(SPRITE_DIR, 'clownfish.png'), { bgThresh: 13 });
const sardinePng = extractRegionToTransparentPng(reefSrc, rmx, 0, reefSrc.width, rmy, path.join(SPRITE_DIR, 'sardine.png'), { bgThresh: 13 });
const pufferPng = extractRegionToTransparentPng(reefSrc, 0, rmy, rmx, reefSrc.height, path.join(SPRITE_DIR, 'puffer.png'), { bgThresh: 13 });
const angelPng = extractRegionToTransparentPng(reefSrc, rmx, rmy, reefSrc.width, reefSrc.height, path.join(SPRITE_DIR, 'angelfish.png'), { bgThresh: 13 });

// 双线性采样真实 3D 渲染纹理细节 (用于赋予合成生物真实的摄影级鳞片、棘刺与金属质感)
function sampleTex(png, u, v) {
  const x = clamp(u, 0, 0.999) * (png.width - 1);
  const y = clamp(v, 0, 0.999) * (png.height - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(png.width - 1, x0 + 1);
  const y1 = Math.min(png.height - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;

  const get = (px, py) => {
    const i = (py * png.width + px) * 4;
    return [png.data[i] / 255, png.data[i + 1] / 255, png.data[i + 2] / 255, png.data[i + 3] / 255];
  };
  const c00 = get(x0, y0), c10 = get(x1, y0), c01 = get(x0, y1), c11 = get(x1, y1);
  return [0, 1, 2, 3].map((k) => mix(mix(c00[k], c10[k], fx), mix(c01[k], c11[k], fx), fy));
}

const mirrorWrap = (val) => {
  const m = ((val % 2) + 2) % 2;
  return m <= 1 ? m : 2 - m;
};

// 从真实 sardine 中心纯银鱼鳞区域无缝镜像采样摄影级鱼鳞高光微纹理 (零接缝、无条纹干扰)
function samplePhotoScaleDetail(x, y, scale = 1.0) {
  const u = 0.36 + mirrorWrap((x * scale) / 95) * 0.24;
  const v = 0.38 + mirrorWrap((y * scale) / 38) * 0.18;
  const [r, g, b] = sampleTex(sardinePng, u, v);
  const lum = 0.3 * r + 0.5 * g + 0.2 * b;
  return clamp(0.76 + (lum - 0.42) * 0.95, 0.58, 1.32);
}

// 从真实 puffer 中心无缝镜像提取立体有机棘皮凹凸质感
function sampleChitinDetail(x, y, scale = 1.0) {
  const u = 0.35 + mirrorWrap((x * scale) / 110) * 0.28;
  const v = 0.35 + mirrorWrap((y * scale) / 110) * 0.28;
  const [r, g, b] = sampleTex(pufferPng, u, v);
  return clamp((0.35 * r + 0.45 * g + 0.2 * b) * 1.32, 0.55, 1.34);
}

function pbrLit({ nx, ny, nz, r, g, b, metallic = 0.15, specPow = 42, specAmp = 0.65, emissive = [0, 0, 0] }) {
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz = Math.max(0.06, nz / len);

  const l1x = 0.22, l1y = -0.34, l1z = 0.91;
  const nd1 = Math.max(0, nx * l1x + ny * l1y + nz * l1z);
  const nd2 = Math.max(0, nx * -0.35 + ny * 0.45 + nz * 0.82);

  const hx = l1x, hy = l1y, hz = l1z + 1.0;
  const hLen = Math.hypot(hx, hy, hz);
  const ndh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen);
  const spec = Math.pow(ndh, specPow) * specAmp + Math.pow(ndh, 8) * (specAmp * 0.24);

  const ao = 0.3 + 0.7 * Math.pow(nz, 0.55);
  const rim = Math.pow(1 - nz, 3.2) * 0.24;
  const diff = (0.28 + nd1 * 0.76 + nd2 * 0.2) * ao;

  const sr = mix(1.0, r * 1.3, metallic);
  const sg = mix(0.98, g * 1.25, metallic);
  const sb = mix(0.95, b * 1.1, metallic);

  return [
    Math.round(clamp(r * diff + spec * sr + rim * 0.15 + emissive[0]) * 255),
    Math.round(clamp(g * diff + spec * sg + rim * 0.48 + emissive[1]) * 255),
    Math.round(clamp(b * diff + spec * sb + rim * 0.68 + emissive[2]) * 255)
  ];
}

function bakeSprite(filename, width, height, fn) {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = fn(x, y, width, height);
      const i = (y * width + x) * 4;
      if (!c || c[3] <= 0.004) {
        png.data[i + 3] = 0;
      } else {
        png.data[i] = c[0];
        png.data[i + 1] = c[1];
        png.data[i + 2] = c[2];
        png.data[i + 3] = Math.round(clamp(c[3]) * 255);
      }
    }
  }
  fs.writeFileSync(path.join(SPRITE_DIR, filename), PNG.sync.write(png));
  console.log(`Upgraded realistic sprite: ${filename}`);
}

// ==================== 2.1 荧光灯笼鱼 (基于真实 angelfish 3D 渲染网格变形 + 深海发光诱饵) ====================
bakeSprite('angler.png', 400, 260, (x, y, w, h) => {
  const cy = h * 0.54;
  const dy = y - cy;
  const ay = Math.abs(dy);

  // 采样变形自真实 angelfish 3D 贴图 (让鱼鳍纹路、鳞片高光与眼球100%摄影级真实!)
  const u = (x - 16) / 318;
  const swell = u > 0.35 && u < 0.95 ? 1.18 : 0.92;
  const v = 0.5 + (dy / (225 * swell));

  let basePixel = null;
  if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
    const [tr, tg, tb, ta] = sampleTex(angelPng, u, v);
    if (ta > 0.03) {
      const lum = 0.299 * tr + 0.587 * tg + 0.114 * tb;
      // 重映射为深海幽蓝紫生物色 + 头部受前方诱饵暖黄光照明
      const lx = 362, ly = cy - 42;
      const lanternLight = Math.pow(clamp(1 - Math.hypot(x - lx, y - ly) / 145), 1.5);
      const bioSpots = Math.pow(clamp(fbm(x * 0.08, y * 0.08) * 1.45 - 0.62), 2) * 1.8;

      const nr = clamp(lum * 0.34 + tr * 0.18 + lanternLight * 0.55);
      const ng = clamp(lum * 0.52 + tb * 0.22 + lanternLight * 0.42 + bioSpots * 0.75);
      const nb = clamp(lum * 1.05 + tb * 0.48 + bioSpots * 0.95);
      basePixel = [Math.round(nr * 255), Math.round(ng * 255), Math.round(nb * 255), ta];
    }
  }

  // 右前额弯曲发光诱饵灯杆与体积光球
  const lx = 362, ly = cy - 42;
  if (x >= 265 && x <= 364) {
    const st = (x - 265) / 99;
    const curveY = (cy - 24) - Math.sin(st * Math.PI * 0.85) * 44 - st * 18;
    const sd = Math.abs(y - curveY);
    if (sd < 3.2) {
      const sa = smoothstep(3.2, 0.8, sd);
      return [175, 230, 255, basePixel ? Math.max(basePixel[3], sa) : sa];
    }
  }
  const orbD = Math.hypot(x - lx, y - ly);
  if (orbD < 32) {
    const core = smoothstep(11, 0, orbD);
    const glow = Math.pow(smoothstep(32, 0, orbD), 1.7);
    const lr = 255;
    const lg = Math.round(mix(210, 255, core));
    const lb = Math.round(mix(70, 245, core));
    const la = clamp(glow + core * 0.5);
    if (basePixel) {
      return [
        Math.min(255, Math.round(basePixel[0] + lr * la * 0.75)),
        Math.min(255, Math.round(basePixel[1] + lg * la * 0.75)),
        Math.min(255, Math.round(basePixel[2] + lb * la * 0.75)),
        clamp(basePixel[3] + la)
      ];
    }
    return [lr, lg, lb, la];
  }

  return basePixel;
});

// ==================== 2.2 蓝鳍利刃剑鱼 (真实 sardine 3D 金属鱼躯 + angelfish 镰刀鳍 + 3D 银白长剑吻) ====================
bakeSprite('swordfish.png', 540, 210, (x, y, w, h) => {
  const cy = h * 0.5;
  const dy = y - cy;
  const ay = Math.abs(dy);

  // 1. 两侧优雅后掠深蓝镰刀胸鳍 & 尾鳍修饰
  let finCol = null;
  if (x >= 18 && x <= 105) {
    // 宽展新月尾鳍 (带弯曲前缘与放射鳍条)
    const ct = (105 - x) / 87;
    const sweep = Math.pow(ct, 0.82);
    const outer = 14 + sweep * 86;
    const inner = Math.pow(Math.max(0, ct - 0.16), 1.1) * 62;
    if (ay <= outer && ay >= inner) {
      const ray = 0.76 + 0.24 * Math.sin((ay - inner) * 0.65);
      const a = smoothstep(outer, outer - 3.5, ay) * smoothstep(inner, inner + 3, ay);
      finCol = [Math.round(28 * ray), Math.round(96 * ray), Math.round(198 * ray), a];
    }
  }
  // 弧形后掠镰刀胸鳍
  if (x >= 235 && x <= 335 && ay >= 22) {
    const fy = (ay - 22) / 76;
    if (fy <= 1.0) {
      const leadX = 328 - Math.pow(fy, 1.25) * 74;
      const trailX = 298 - Math.pow(fy, 1.15) * 62;
      if (x <= leadX && x >= trailX) {
        const ray = 0.78 + 0.22 * Math.sin(fy * 28);
        const a = smoothstep(leadX, leadX - 3, x) * smoothstep(trailX, trailX + 3, x) * smoothstep(1.0, 0.88, fy);
        finCol = [Math.round(32 * ray), Math.round(112 * ray), Math.round(218 * ray), a];
      }
    }
  }

  // 2. 真实 3D 金属鱼躯采样 (sardine.png 俯视重塑)
  const u = (x - 42) / 365;
  const v = 0.5 + dy / 118;
  if (u >= 0.08 && u <= 0.98 && v >= 0.12 && v <= 0.88) {
    // 俯视流线收窄包络
    const halfSpan = u < 0.66
      ? 35 * Math.pow(Math.sin((u / 0.66) * (Math.PI * 0.5)), 0.62)
      : 35 * Math.pow(Math.cos(((u - 0.66) / 0.34) * (Math.PI * 0.48)), 0.82);

    if (ay <= halfSpan) {
      const sv = 0.5 + (dy / Math.max(1, halfSpan)) * 0.32;
      const [sr, sg, sb, sa] = sampleTex(sardinePng, clamp(u, 0.08, 0.92), sv);
      if (sa > 0.1) {
        const lum = 0.3 * sr + 0.5 * sg + 0.2 * sb;
        const vr = dy / Math.max(1, halfSpan);
        const nz = Math.sqrt(Math.max(0.1, 1 - vr * vr));
        const tigerBar = 0.86 + 0.14 * Math.sin(x * 0.22 + fbm(x * 0.04, y * 0.04) * 3);
        const flankSilver = smoothstep(0.45, 0.95, Math.abs(vr));

        const rgb = pbrLit({
          nx: (u - 0.62) * 0.3,
          ny: vr * 0.85,
          nz,
          r: mix(0.08, 0.68, flankSilver) * (0.55 + lum * 0.85) * tigerBar,
          g: mix(0.38, 0.78, flankSilver) * (0.55 + lum * 0.85) * tigerBar,
          b: mix(0.86, 0.95, flankSilver) * (0.65 + lum * 0.75),
          metallic: 0.55,
          specPow: 58,
          specAmp: 0.82
        });

        // 俯视剑鱼两侧流光眼
        const eyeD = Math.hypot((x - 364) / 7.5, (ay - 14) / 4.8);
        if (eyeD < 1.0) {
          if (Math.hypot(x - 366, ay - 13) < 2.0) return [255, 255, 255, 1];
          return eyeD < 0.65 ? [10, 16, 30, 1] : [150, 210, 255, 1];
        }
        return [...rgb, smoothstep(halfSpan, halfSpan - 2.5, ay)];
      }
    }
  }

  // 3. 右前端拉丝钛银长剑吻 (x: 386 .. 528)
  if (x >= 384 && x <= 528) {
    const bt = (x - 384) / 144;
    const bw = mix(9.5, 1.0, Math.pow(bt, 0.85));
    if (ay <= bw) {
      const vr = dy / bw;
      const nz = Math.sqrt(Math.max(0.12, 1 - vr * vr));
      const rgb = pbrLit({
        nx: 0.12,
        ny: vr * 0.88,
        nz,
        r: 0.8,
        g: 0.86,
        b: 0.94,
        metallic: 0.9,
        specPow: 78,
        specAmp: 1.0
      });
      return [...rgb, smoothstep(bw, bw - 1.4, ay)];
    }
  }

  return finCol;
});

// ==================== 2.3 深海绿海龟 (真实有机棘皮纹理 + 琥珀祖母绿太阳纹龟甲 + 弧形海龟桨鳍) ====================
bakeSprite('turtle.png', 340, 280, (x, y, w, h) => {
  const cx = 152, cy = h * 0.5;
  const dx = x - cx, dy = y - cy;
  const ay = Math.abs(dy);

  const skinDetail = sampleChitinDetail(x, y, 0.85);

  // 1. 弧形回旋镖前桨鳍 & 后脚蹼 (绘制在背甲下方自然衔接)
  let limbPixel = null;
  // 前大桨鳍：沿弧线 (cx+34, 48) -> (cx+64, 92) -> (cx+16, 130)
  if (ay >= 38 && ay <= 134 && x >= cx - 10 && x <= cx + 88) {
    const ft = (ay - 38) / 96;
    const centerCurveX = cx + 44 + Math.sin(ft * Math.PI * 0.85) * 18 - ft * 32;
    const halfFlipW = 24 * Math.sin(clamp(ft * 0.92 + 0.08) * Math.PI);
    const fd = Math.abs(x - centerCurveX);
    if (fd <= halfFlipW) {
      const vr = (x - centerCurveX) / Math.max(1, halfFlipW);
      const nz = Math.sqrt(Math.max(0.1, 1 - vr * vr));
      const rgb = pbrLit({
        nx: vr * 0.65,
        ny: Math.sign(dy) * 0.35,
        nz,
        r: 0.28 * skinDetail,
        g: 0.48 * skinDetail,
        b: 0.22 * skinDetail,
        specPow: 34,
        specAmp: 0.48
      });
      limbPixel = [...rgb, smoothstep(halfFlipW, halfFlipW - 2.5, fd)];
    }
  }
  // 后小脚蹼
  if (!limbPixel && ay >= 34 && ay <= 92 && x >= cx - 118 && x <= cx - 52) {
    const bt = (ay - 34) / 58;
    const bCurveX = cx - 68 - bt * 28;
    const bHalfW = 17 * Math.sin(clamp(bt * 0.85 + 0.12) * Math.PI);
    const bd = Math.abs(x - bCurveX);
    if (bd <= bHalfW) {
      const rgb = pbrLit({
        nx: -0.3,
        ny: Math.sign(dy) * 0.4,
        nz: 0.78,
        r: 0.26 * skinDetail,
        g: 0.45 * skinDetail,
        b: 0.2 * skinDetail,
        specPow: 30,
        specAmp: 0.42
      });
      limbPixel = [...rgb, smoothstep(bHalfW, bHalfW - 2.5, bd)];
    }
  }

  // 右前端圆润海龟头与颈部
  const headD = Math.hypot((x - (cx + 112)) / 34, dy / 22);
  if (headD <= 1.0 || (x >= cx + 72 && x <= cx + 105 && ay <= 16)) {
    const hd = x < cx + 96 ? ay / 16 : headD;
    const eyeD = Math.hypot((x - (cx + 127)) / 6.5, (ay - 12.5) / 4.2);
    if (eyeD < 1.0) {
      if (Math.hypot(x - (cx + 129), ay - 11.5) < 1.8) return [250, 252, 255, 1];
      return [16, 22, 18, 1];
    }
    const nz = Math.sqrt(Math.max(0.12, 1 - Math.min(1, hd * hd)));
    const rgb = pbrLit({
      nx: (x - (cx + 110)) / 36,
      ny: dy / 22,
      nz,
      r: 0.31 * skinDetail,
      g: 0.51 * skinDetail,
      b: 0.24 * skinDetail,
      specPow: 38,
      specAmp: 0.55
    });
    return [...rgb, smoothstep(1.0, 0.9, hd)];
  }

  // 2. 立体玳瑁绿海龟背甲 (心形水滴椭圆 + 自然放射玳瑁花纹，无生硬黑线与白边)
  const taper = 1 - (dx / 105) * 0.08;
  const shellD = Math.hypot(dx / 95, (dy * taper) / 76);
  if (shellD <= 1.0) {
    const nz = Math.sqrt(Math.max(0.08, 1 - shellD * shellD));
    // 13块解剖学盾片柔和接缝 (中轴5块椎盾 + 两侧各4块肋盾 + 外圈缘盾)
    const inInner = shellD < 0.84;
    const ribSeam = inInner
      ? smoothstep(0.0, 0.06, Math.abs(Math.abs(dy) - 24)) *
        smoothstep(0.0, 0.07, Math.abs(((dx + 90) % 36) - 18) / 18)
      : smoothstep(0.0, 0.08, Math.abs(((Math.atan2(dy, dx) + Math.PI) % 0.52) - 0.26) / 0.26);
    const ringSeam = smoothstep(0.0, 0.045, Math.abs(shellD - 0.84));
    const seamFactor = 0.62 + 0.38 * Math.min(ribSeam, ringSeam);

    const mottle = fbm(x * 0.055, y * 0.055, 4);
    const sunStreak = 0.75 + 0.45 * Math.sin(dx * 0.14 + mottle * 5.5);

    const r = (0.14 + mottle * 0.22 * sunStreak) * seamFactor;
    const g = (0.38 + mottle * 0.28 * sunStreak) * seamFactor;
    const b = (0.2 + mottle * 0.12) * seamFactor;

    const rgb = pbrLit({
      nx: (dx / 95) * 0.82 + (mottle - 0.5) * 0.18,
      ny: (dy / 76) * 0.82,
      nz,
      r,
      g,
      b,
      specPow: 56,
      specAmp: 0.78
    });
    const sa = smoothstep(1.0, 0.96, shellD);
    if (limbPixel && sa < 0.99) {
      return [
        Math.round(mix(limbPixel[0], rgb[0], sa)),
        Math.round(mix(limbPixel[1], rgb[1], sa)),
        Math.round(mix(limbPixel[2], rgb[2], sa)),
        clamp(limbPixel[3] + sa)
      ];
    }
    return [...rgb, sa];
  }

  return limbPixel;
});

// ==================== 2.4 帝王魔鬼蝠鲼 (有机蝠翼流线弧面 + 自然云斑皮肤与荧光星点) ====================
bakeSprite('manta.png', 430, 450, (x, y, w, h) => {
  const cy = h * 0.5;
  const dy = y - cy;
  const ay = Math.abs(dy);

  // 渐变细长尾鞭
  if (x >= 10 && x <= 132) {
    const tw = mix(1.0, 4.2, (x - 10) / 122);
    if (ay <= tw) {
      return [18, 52, 92, smoothstep(tw, tw - 1.2, ay)];
    }
  }

  // 有机双曲蝠翼轮廓：前缘微凸后掠，后缘优雅内凹S曲线
  if (x >= 120 && x <= 408) {
    // 对任意翼展高度 ay，求翼的前缘 leadX(ay) 与后缘 trailX(ay)
    const s = ay / 206; // 0 = 中轴脊柱, 1 = 翼尖
    if (s <= 1.0) {
      const leadX = 368 - Math.pow(s, 1.12) * 142 + Math.sin(s * Math.PI) * 16;
      const trailX = 126 + Math.pow(s, 0.78) * 96 + Math.sin(s * Math.PI) * 10;

      // 前端双头鳍角 (Cephalic lobes) 与口部弧形凹口
      let actualLeadX = leadX;
      if (ay < 38) {
        const hornProfile = ay > 14 ? 368 + Math.sin(((ay - 14) / 24) * Math.PI) * 34 : 352 + (ay / 14) * 12;
        actualLeadX = hornProfile;
      }

      if (x >= trailX && x <= actualLeadX) {
        const chord = Math.max(1, actualLeadX - trailX);
        const cu = (x - trailX) / chord;
        const alpha =
          smoothstep(trailX, trailX + 3.5, x) *
          smoothstep(actualLeadX, actualLeadX - 3.5, x) *
          smoothstep(1.0, 0.96, s);

        // 两侧头角外缘眼点
        if (Math.hypot(x - 364, ay - 36) < 4.5) {
          return [12, 18, 28, alpha];
        }

        const spineBump = Math.exp(-(dy * dy) / 950) * 0.36;
        const wingArch = Math.sin(cu * Math.PI) * (1 - s * 0.55) * 0.65 + 0.25 + spineBump;
        const mottle = fbm(x * 0.032, y * 0.032, 4);

        // 帝王蝠鲼标志性肩部亮青白翼斑 + 星点斑纹
        const shoulderPatch =
          Math.exp(-Math.pow((x - 305) / 34, 2)) *
          smoothstep(16, 42, ay) *
          smoothstep(105, 62, ay) *
          (0.55 + mottle * 0.35);
        const dots = Math.pow(clamp(noise2(x * 0.11, y * 0.11) * 1.32 - 0.52), 3) * 0.75 * (1 - s * 0.4);

        const rgb = pbrLit({
          nx: (cu - 0.58) * 0.48,
          ny: (dy / 210) * 0.55,
          nz: wingArch,
          r: 0.05 + mottle * 0.06 + shoulderPatch * 0.52 + dots * 0.25,
          g: 0.19 + mottle * 0.14 + shoulderPatch * 0.68 + dots * 0.62,
          b: 0.38 + mottle * 0.18 + shoulderPatch * 0.74 + dots * 0.78,
          specPow: 44,
          specAmp: 0.62,
          emissive: [0, dots * 0.22, dots * 0.35]
        });
        return [...rgb, alpha];
      }
    }
  }
  return null;
});

// ==================== 2.5 高压闪电水母 (柔和荷叶边半透明水晶伞盖 + 四叶荧光生殖腺 + 12缕飘逸电光丝带) ====================
bakeSprite('jellyfish.png', 400, 270, (x, y, w, h) => {
  const cy = h * 0.5;
  const dy = y - cy;
  const ay = Math.abs(dy);

  // 1. 先计算左侧与伞内延伸出的 12 条柔顺半透明电光触手丝带
  let tentR = 0, tentG = 0, tentB = 0, tentA = 0;
  if (x >= 12 && x <= 295) {
    const prog = (x - 12) / 283; // 0=尾梢, 1=伞心
    for (let k = 0; k < 12; k++) {
      const spread = (k - 5.5) * 15.5 * (0.55 + prog * 0.45);
      const wave =
        Math.sin(x * 0.042 + k * 1.15) * (14 * (1 - prog * 0.5)) +
        Math.cos(x * 0.085 - k * 0.7) * 5;
      const ty = cy + spread + wave;
      const dist = Math.abs(y - ty);
      const width = (k % 3 === 0 ? 4.8 : 2.4) * (0.35 + prog * 0.75);
      if (dist < width) {
        const a = smoothstep(width, 0.2, dist) * (0.18 + Math.pow(prog, 0.7) * 0.68);
        const isViolet = k % 2 === 0;
        const cr = isViolet ? 228 : 72;
        const cg = isViolet ? 125 : 235;
        const cb = 255;
        tentR = Math.min(255, tentR + cr * a);
        tentG = Math.min(255, tentG + cg * a);
        tentB = Math.min(255, tentB + cb * a);
        tentA = clamp(tentA + a * 0.82);
      }
    }
  }

  // 2. 右侧晶莹半透明水母钟形伞盖 (荷叶扇贝曲边，绝不生硬直线截断)
  const dx = x - 266;
  const scallopSkirt = -28 + Math.cos((dy / 106) * Math.PI * 0.5) * 16 + Math.sin(dy * 0.22) * 5.5;
  const domeEll = Math.hypot(dx / 108, dy / 106);

  if (domeEll <= 1.0 && dx >= scallopSkirt && ay <= 106) {
    const skirtFade = smoothstep(scallopSkirt, scallopSkirt + 14, dx);
    const edgeFade = smoothstep(1.0, 0.94, domeEll);
    const nz = Math.sqrt(Math.max(0.05, 1 - domeEll * domeEll));
    const fresnel = Math.pow(1 - nz, 2.1);

    // 伞内四叶紫粉荧光核心与放射经络线
    const ang = Math.atan2(dy, dx - 12);
    const cloverR = 36 * (0.65 + 0.35 * Math.cos(ang * 4));
    const coreGlow = smoothstep(cloverR, 4, Math.hypot(dx - 12, dy));
    const radialRib = Math.pow(Math.abs(Math.cos(ang * 8)), 6) * 0.35;

    const rgb = pbrLit({
      nx: dx / 108,
      ny: dy / 106,
      nz,
      r: 0.16 + coreGlow * 0.82 + fresnel * 0.38,
      g: 0.65 + radialRib * 0.4 + fresnel * 0.72,
      b: 0.98,
      specPow: 76,
      specAmp: 0.95,
      emissive: [coreGlow * 0.55, fresnel * 0.48 + radialRib * 0.3, 0.48]
    });

    const domeA = clamp((0.42 + fresnel * 0.52 + coreGlow * 0.45) * skirtFade * edgeFade);
    return [
      Math.min(255, Math.round(rgb[0] * domeA + tentR * (1 - domeA * 0.55))),
      Math.min(255, Math.round(rgb[1] * domeA + tentG * (1 - domeA * 0.55))),
      Math.min(255, Math.round(rgb[2] * domeA + tentB * (1 - domeA * 0.55))),
      clamp(domeA + tentA * 0.65)
    ];
  }

  return tentA > 0.01 ? [Math.round(tentR), Math.round(tentG), Math.round(tentB), tentA] : null;
});

// ==================== 2.6 深海重甲炸弹蟹 (3段式弯曲节肢 + 弧形巨螯 + 背负真实 3D 机械等离子水雷) ====================
bakeSprite('bombcrab.png', 360, 340, (x, y, w, h) => {
  const cx = 166, cy = h * 0.5;
  const dx = x - cx, dy = y - cy;
  const ay = Math.abs(dy);
  const chitin = sampleChitinDetail(x, y, 1.1);

  // 1. 背部正中央镶嵌真实 3D 渲染黄铜符文等离子深水雷 (采样自 turretBasePng + 闪烁赤红高能引信核!)
  const mx = x - (cx - 4);
  const mineDist = Math.hypot(mx, dy);
  if (mineDist <= 46) {
    const tu = 0.5 + (mx / 124);
    const tv = 0.5 + (dy / 124);
    const [tr, tg, tb, ta] = sampleTex(turretBasePng, tu, tv);
    if (mineDist < 14) {
      const core = 1 - mineDist / 14;
      return [
        255,
        Math.round(mix(45, 240, core * core)),
        Math.round(mix(25, 130, core * core)),
        1
      ];
    }
    if (ta > 0.2) {
      const sphereShade = 0.6 + 0.6 * Math.sqrt(Math.max(0.08, 1 - (mineDist / 46) ** 2));
      return [
        Math.min(255, Math.round(tr * 255 * sphereShade)),
        Math.min(255, Math.round(tg * 255 * sphereShade)),
        Math.min(255, Math.round(tb * 255 * sphereShade)),
        smoothstep(46, 43.5, mineDist)
      ];
    }
  }

  // 2. 扇贝棘刺帝王蟹甲壳
  const spikeRim = 1 + 0.045 * Math.cos(Math.atan2(dy, dx) * 12);
  const shellD = Math.hypot(dx / 70, dy / 86) / spikeRim;
  if (shellD <= 1.0) {
    // 突出晶亮黑眼柄
    const eyeD = Math.hypot((x - (cx + 68)) / 7, (ay - 23) / 5.5);
    if (eyeD < 1.0) {
      if (Math.hypot(x - (cx + 70), ay - 22) < 2) return [255, 255, 255, 1];
      return [18, 16, 22, 1];
    }
    const nz = Math.sqrt(Math.max(0.1, 1 - Math.min(1, shellD * shellD)));
    const rgb = pbrLit({
      nx: (dx / 70) * 0.8,
      ny: (dy / 86) * 0.8,
      nz,
      r: 0.78 * chitin,
      g: 0.14 * chitin,
      b: 0.08 * chitin,
      specPow: 52,
      specAmp: 0.82
    });
    return [...rgb, smoothstep(1.0, 0.94, shellD)];
  }

  // 3. 右前方弯曲关节双螯 (大臂 + 弧形月牙双钳指，无生硬矩形白块)
  const armSeg = distToSegment(x, ay, cx + 44, 54, cx + 82, 74);
  if (armSeg.d <= 14) {
    const nz = Math.sqrt(Math.max(0.12, 1 - (armSeg.d / 14) ** 2));
    const rgb = pbrLit({ nx: 0.2, ny: Math.sign(dy) * 0.4, nz, r: 0.82 * chitin, g: 0.18 * chitin, b: 0.09, specPow: 48, specAmp: 0.75 });
    return [...rgb, smoothstep(14, 11.5, armSeg.d)];
  }
  // 外弯大钳指与内弯小钳指构成真实蟹螯
  const outerFinger = distToSegment(x, ay, cx + 80, 74, cx + 138, 66);
  const outerR = mix(20, 4.5, outerFinger.t);
  const innerFinger = distToSegment(x, ay, cx + 82, 66, cx + 132, 52);
  const innerR = mix(11, 3.5, innerFinger.t);

  if (outerFinger.d <= outerR || innerFinger.d <= innerR) {
    const isOuter = outerFinger.d / outerR <= innerFinger.d / innerR;
    const ratio = isOuter ? outerFinger.d / outerR : innerFinger.d / innerR;
    const tipIvory = (isOuter ? outerFinger.t : innerFinger.t) > 0.78 ? 0.45 : 0;
    const nz = Math.sqrt(Math.max(0.12, 1 - ratio * ratio));
    const rgb = pbrLit({
      nx: 0.25,
      ny: Math.sign(dy) * 0.5,
      nz,
      r: mix(0.86 * chitin, 0.96, tipIvory),
      g: mix(0.18 * chitin, 0.88, tipIvory),
      b: mix(0.1, 0.72, tipIvory),
      specPow: 56,
      specAmp: 0.85
    });
    return [...rgb, smoothstep(1.0, 0.86, ratio)];
  }

  // 4. 两侧各 4 条两段折弯棘刺蟹腿 (大腿外展 -> 小腿向后弯钩尖爪)
  const legBases = [
    { bx: cx + 18, by: 72, kx: cx + 30, ky: 122, tx: cx + 8, ty: 158 },
    { bx: cx - 4, by: 78, kx: cx + 2, ky: 130, tx: cx - 24, ty: 164 },
    { bx: cx - 26, by: 76, kx: cx - 28, ky: 126, tx: cx - 58, ty: 156 },
    { bx: cx - 46, by: 66, kx: cx - 58, ky: 108, tx: cx - 88, ty: 132 }
  ];
  for (const leg of legBases) {
    const s1 = distToSegment(x, ay, leg.bx, leg.by, leg.kx, leg.ky);
    const r1 = mix(11.5, 8.5, s1.t);
    const s2 = distToSegment(x, ay, leg.kx, leg.ky, leg.tx, leg.ty);
    const r2 = mix(8.5, 2.5, s2.t);
    if (s1.d <= r1 || s2.d <= r2) {
      const ratio = Math.min(s1.d / r1, s2.d / r2);
      const nz = Math.sqrt(Math.max(0.12, 1 - ratio * ratio));
      const rgb = pbrLit({
        nx: -0.15,
        ny: Math.sign(dy) * 0.45,
        nz,
        r: 0.82 * chitin,
        g: 0.21 * chitin,
        b: 0.1,
        specPow: 44,
        specAmp: 0.7
      });
      return [...rgb, smoothstep(1.0, 0.82, ratio)];
    }
  }

  return null;
});

// ==================== 2.7 深海黄金巨鲨 (流线大白鲨解剖轮廓 + 真实摄影级金属微鳞高光 + 弧形胸尾鳍) ====================
bakeSprite('goldshark.png', 600, 290, (x, y, w, h) => {
  const cy = h * 0.5;
  const dy = y - cy;
  const ay = Math.abs(dy);
  const photoMicro = samplePhotoScaleDetail(x, y, 1.35);

  // 1. 弧形后掠大胸鳍 (前缘圆滑后弯，后缘内凹弧线)
  let finPixel = null;
  if (x >= 265 && x <= 425 && ay >= 40 && ay <= 138) {
    const ft = (ay - 40) / 98;
    const leadX = 418 - Math.pow(ft, 1.18) * 116;
    const trailX = 335 - Math.pow(ft, 0.9) * 58 + Math.sin(ft * Math.PI) * 12;
    if (x <= leadX && x >= trailX) {
      const chordU = (x - trailX) / Math.max(1, leadX - trailX);
      const rgb = pbrLit({
        nx: (chordU - 0.65) * 0.45,
        ny: Math.sign(dy) * 0.42,
        nz: 0.82,
        r: 0.95 * photoMicro,
        g: 0.68 * photoMicro,
        b: 0.14 * photoMicro,
        metallic: 0.86,
        specPow: 58,
        specAmp: 0.95
      });
      const fa = smoothstep(leadX, leadX - 3, x) * smoothstep(trailX, trailX + 3, x) * smoothstep(1.0, 0.92, ft);
      finPixel = [...rgb, fa];
    }
  }

  // 腹臀小稳定鳍
  if (!finPixel && x >= 165 && x <= 220 && ay >= 20 && ay <= 54) {
    const pt = (ay - 20) / 34;
    const lx = 216 - pt * 36;
    const tx = 186 - pt * 18;
    if (x <= lx && x >= tx) {
      const rgb = pbrLit({ nx: -0.2, ny: Math.sign(dy) * 0.4, nz: 0.8, r: 0.9 * photoMicro, g: 0.62 * photoMicro, b: 0.12, metallic: 0.82, specPow: 48, specAmp: 0.8 });
      finPixel = [...rgb, smoothstep(lx, lx - 2.5, x) * smoothstep(tx, tx + 2.5, x)];
    }
  }

  // 强劲弧形新月大尾鳍
  if (x >= 14 && x <= 118) {
    const ct = (118 - x) / 104;
    const outer = 13 + Math.pow(ct, 0.86) * 96;
    const inner = Math.pow(Math.max(0, ct - 0.2), 1.15) * 68;
    if (ay <= outer && ay >= inner) {
      const ray = 0.88 + 0.12 * Math.sin((ay - inner) * 0.55);
      const rgb = pbrLit({
        nx: -0.28,
        ny: Math.sign(dy) * 0.35,
        nz: 0.84,
        r: 0.95 * ray * photoMicro,
        g: 0.68 * ray * photoMicro,
        b: 0.14 * ray,
        metallic: 0.85,
        specPow: 56,
        specAmp: 0.92
      });
      finPixel = [...rgb, smoothstep(outer, outer - 3.5, ay) * smoothstep(inner, inner + 3, ay)];
    }
  }

  // 2. 流线肌肉感大白鲨主躯干 (x: 96 .. 576)
  if (x >= 96 && x <= 576) {
    const u = (x - 96) / 480;
    // 尾柄细劲 -> 胸肩宽阔浑厚 -> 锥形流线鲨吻
    let halfW;
    if (u < 0.64) {
      halfW = 11 + 50 * Math.pow(Math.sin((u / 0.64) * (Math.PI * 0.5)), 0.78);
    } else {
      const su = (u - 0.64) / 0.36;
      halfW = 61 * Math.pow(Math.cos(su * (Math.PI * 0.49)), 0.74);
    }

    if (ay <= halfW) {
      // 深邃黑曜石鲨眼
      const eyeD = Math.hypot((x - 522) / 7.5, (ay - 28) / 4.8);
      if (eyeD < 1.0) {
        if (Math.hypot(x - 524, ay - 27) < 2.0) return [255, 250, 220, 1];
        return [18, 14, 10, 1];
      }

      // 弧形暗金五道鳃裂
      let gillFactor = 1.0;
      if (x >= 432 && x <= 474 && ay >= 30 && ay <= 52) {
        const curveX = x + (ay - 40) * 0.25;
        const gWave = Math.sin((curveX - 432) * 0.72);
        if (gWave > 0.74) gillFactor = 0.38;
      }

      const vr = dy / Math.max(1, halfW);
      const nz = Math.sqrt(Math.max(0.08, 1 - vr * vr));
      // 虎鲨自然熔金暗纹与摄影级微鳞光泽
      const tigerMottle = 0.86 + 0.22 * fbm(x * 0.045, y * 0.075, 4);
      const dorsalBronze = mix(0.84, 1.08, Math.abs(vr)); // 背脊深古铜金 -> 侧腹耀眼香槟金
      // 中央立体高耸鲨鱼背鳍山脊 (x: 270..385)
      const inDorsalFin = x >= 265 && x <= 390 && ay <= 11 * Math.sin(((x - 265) / 125) * Math.PI);
      const finBump = inDorsalFin ? 0.38 : 0;

      const rgb = pbrLit({
        nx: (u - 0.64) * 0.36,
        ny: vr * 0.86 - (inDorsalFin ? Math.sign(dy) * 0.35 : 0),
        nz: nz + finBump,
        r: 0.96 * photoMicro * tigerMottle * gillFactor * dorsalBronze,
        g: (inDorsalFin ? 0.58 : 0.71) * photoMicro * tigerMottle * gillFactor * dorsalBronze,
        b: 0.15 * photoMicro * gillFactor,
        metallic: 0.88,
        specPow: 68,
        specAmp: 1.12
      });
      return [...rgb, smoothstep(halfW, halfW - 2.5, ay)];
    }
  }

  return finPixel;
});

// ==================== 2.8 终极BOSS：远古黄金海龙王 (帝王金鳞+分叉珊瑚龙角+飘逸长龙须+四爪龙足+流火尾羽) ====================
bakeSprite('dragonboss.png', 880, 260, (x, y, w, h) => {
  const cy = h * 0.5;
  const dy = y - cy;
  const ay = Math.abs(dy);
  const photoScale = samplePhotoScaleDetail(x * 1.1, y * 1.1, 1.45);

  // 1. 前后四只弯曲有力的黄金四爪龙足 (肩->肘->腕->张开四龙爪)
  let limbPixel = null;
  for (const baseX of [285, 590]) {
    const shX = baseX, shY = 22;
    const elX = baseX - 24, elY = 64;
    const wrX = baseX + 6, wrY = 96;
    const s1 = distToSegment(x, ay, shX, shY, elX, elY);
    const s2 = distToSegment(x, ay, elX, elY, wrX, wrY);
    let bestRatio = Math.min(s1.d / mix(14, 10, s1.t), s2.d / mix(10, 7.5, s2.t));
    let isClaw = false;

    // 4 根锋利玉金龙爪指
    for (const [cxOff, cyOff] of [[24, 98], [20, 112], [6, 120], [-10, 116]]) {
      const cs = distToSegment(x, ay, wrX, wrY, baseX + cxOff, cyOff);
      const cr = cs.d / mix(5.2, 1.3, cs.t);
      if (cr < bestRatio) {
        bestRatio = cr;
        isClaw = cs.t > 0.55;
      }
    }

    if (bestRatio <= 1.0) {
      const nz = Math.sqrt(Math.max(0.12, 1 - bestRatio * bestRatio));
      const rgb = pbrLit({
        nx: 0.15,
        ny: Math.sign(dy) * 0.45,
        nz,
        r: isClaw ? 0.98 : 0.94 * photoScale,
        g: isClaw ? 0.92 : 0.68 * photoScale,
        b: isClaw ? 0.72 : 0.15,
        metallic: isClaw ? 0.4 : 0.86,
        specPow: 60,
        specAmp: 0.95
      });
      limbPixel = [...rgb, smoothstep(1.0, 0.82, bestRatio)];
    }
  }

  // 2. 左端飘逸赤金火焰龙尾羽扇 (x: 12 .. 118)
  if (x >= 12 && x <= 118) {
    const ft = (118 - x) / 106;
    const spread = 14 + Math.pow(ft, 0.85) * 66;
    const waveNotch = (0.5 + 0.5 * Math.cos(dy * 0.15)) * 22 * ft;
    if (ay <= spread && x >= 12 + waveNotch) {
      const ray = 0.82 + 0.18 * Math.sin(dy * 0.45);
      const goldTip = smoothstep(0.55, 0.95, ay / spread);
      const rgb = pbrLit({
        nx: -0.25,
        ny: (dy / spread) * 0.45,
        nz: 0.86,
        r: 0.96 * ray,
        g: mix(0.18, 0.76, goldTip) * ray,
        b: 0.12,
        metallic: 0.65,
        specPow: 52,
        specAmp: 0.88
      });
      limbPixel = [...rgb, smoothstep(spread, spread - 3.5, ay) * 0.95];
    }
  }

  // 3. 右端吻部向两侧飘逸长金龙须 & 分叉珊瑚金龙角
  if (x >= 770 && x <= 876) {
    const wt = (x - 825) / 50;
    if (wt >= -0.9 && wt <= 1.0 && ay >= 14) {
      const wy = 16 + Math.sin((wt + 0.9) * Math.PI * 0.85) * 46 + (wt + 0.9) * 14;
      const wd = Math.abs(ay - wy);
      const wThick = mix(3.8, 1.0, clamp((ay - 14) / 60));
      if (wd <= wThick) {
        limbPixel = [253, 220, 88, smoothstep(wThick, 0.3, wd)];
      }
    }
  }
  // 向后分叉的威严珊瑚金龙角
  const mainHorn = distToSegment(x, ay, 766, 22, 692, 76);
  const branchHorn = distToSegment(x, ay, 728, 50, 698, 96);
  const hRatio = Math.min(mainHorn.d / mix(10, 2.5, mainHorn.t), branchHorn.d / mix(7, 2.2, branchHorn.t));
  if (hRatio <= 1.0) {
    const nz = Math.sqrt(Math.max(0.12, 1 - hRatio * hRatio));
    const rgb = pbrLit({
      nx: -0.25,
      ny: Math.sign(dy) * 0.5,
      nz,
      r: 0.95,
      g: mix(0.68, 0.22, mainHorn.t),
      b: 0.14,
      metallic: 0.72,
      specPow: 58,
      specAmp: 0.92
    });
    limbPixel = [...rgb, smoothstep(1.0, 0.8, hRatio)];
  }

  // 4. 修长威猛帝王金鳞龙躯 (x: 102 .. 742)
  if (x >= 102 && x <= 742) {
    const u = (x - 102) / 640;
    const bodyW = mix(12, 36, Math.pow(u, 0.52)) * (1 + 0.03 * Math.sin(u * Math.PI * 6));
    // 两侧赤金飘带护鳍裙边
    const frillW = bodyW + 7 + 4 * Math.sin(x * 0.12);
    if (ay <= frillW && ay > bodyW - 2) {
      const fa = smoothstep(frillW, bodyW - 1, ay) * 0.85;
      limbPixel = [235, 68, 36, fa];
    }

    if (ay <= bodyW) {
      const vr = dy / bodyW;
      const nz = Math.sqrt(Math.max(0.08, 1 - vr * vr));
      const isSpineFin = ay < 6.5 * (0.65 + 0.35 * Math.sin(x * 0.24));
      const bronzeEdge = mix(0.82, 1.08, 1 - Math.abs(vr) * 0.35);

      const rgb = pbrLit({
        nx: (photoScale - 0.9) * 0.6,
        ny: vr * 0.88,
        nz: isSpineFin ? 0.98 : nz,
        r: isSpineFin ? 0.95 : 0.98 * photoScale * bronzeEdge,
        g: isSpineFin ? 0.2 : 0.73 * photoScale * bronzeEdge,
        b: isSpineFin ? 0.12 : 0.15 * photoScale,
        metallic: isSpineFin ? 0.45 : 0.9,
        specPow: 70,
        specAmp: 1.15
      });
      return [...rgb, smoothstep(bodyW, bodyW - 2.5, ay)];
    }
  }

  // 5. 浮雕雕刻帝王龙头 (x: 728 .. 858，置于颈部顶层)
  if (x >= 728 && x <= 858) {
    const hu = (x - 728) / 130;
    // 解剖学龙头轮廓：颈收 -> 颧骨怒张 -> 鼻梁收窄 -> 龙吻微张
    let headW;
    if (hu < 0.36) headW = mix(34, 52, Math.sin((hu / 0.36) * (Math.PI * 0.5)));
    else if (hu < 0.72) headW = mix(52, 30, (hu - 0.36) / 0.36);
    else headW = mix(30, 14, (hu - 0.72) / 0.28);

    if (ay <= headW) {
      // 威严炽焰琥珀竖瞳龙睛 (带眉骨深阴影)
      const eyeD = Math.hypot((x - 788) / 9.5, (ay - 23) / 6.0);
      if (eyeD < 1.0) {
        if (Math.abs(x - 789) < 2.0 && Math.abs(ay - 23) < 4.5) return [30, 5, 5, 1]; // 霸气龙竖瞳
        return [255, Math.round(mix(60, 235, 1 - eyeD)), 25, 1];
      }

      const vr = dy / Math.max(1, headW);
      const nz = Math.sqrt(Math.max(0.1, 1 - vr * vr));
      const browRidge = Math.exp(-Math.pow((ay - 17) / 8, 2)) * 0.25;
      const mottle = 0.88 + 0.24 * fbm(x * 0.08, y * 0.08, 3);

      const rgb = pbrLit({
        nx: (hu - 0.4) * 0.5,
        ny: vr * 0.82,
        nz: nz + browRidge,
        r: 0.98 * photoScale * mottle,
        g: 0.74 * photoScale * mottle,
        b: 0.16 * photoScale,
        metallic: 0.9,
        specPow: 72,
        specAmp: 1.18
      });
      return [...rgb, smoothstep(headW, headW - 2.5, ay)];
    }
  }

  return limbPixel;
});
