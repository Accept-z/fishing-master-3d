import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = process.cwd();
const TMP_DIR = path.join(ROOT, 'raw_fish_frames');
const SPRITE_DIR = path.join(ROOT, 'assets', 'sprites');
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(SPRITE_DIR, { recursive: true });

// 12 种海洋生物映射到原版电玩城 FishMaster 3D 渲染逐帧序列 (每种均匀采样 8 帧构成丝滑闭环动画)
const SPECIES_MAP = [
  { id: 'clownfish', prefix: '小丑鱼', total: 25 },
  { id: 'sardine', prefix: '小蓝鱼', total: 20 },
  { id: 'puffer', prefix: '刺猬鱼', total: 23 },
  { id: 'angelfish', prefix: '神仙鱼', total: 24 },
  { id: 'turtle', prefix: '乌龟', total: 16 },
  { id: 'angler', prefix: '灯笼鱼', total: 24 },
  { id: 'manta', prefix: '魔鬼鱼', total: 24 },
  { id: 'jellyfish', prefix: '孔雀鱼', total: 24 },
  { id: 'bombcrab', prefix: '石斑鱼', total: 24 },
  { id: 'swordfish', prefix: '枪鱼', total: 20 },
  { id: 'goldshark', prefix: '银鲨', total: 24 },
  { id: 'dragonboss', prefix: '金鲨', total: 24 }
];

const FRAME_COUNT = 8;
const BASE_URL = 'https://raw.githubusercontent.com/WindCloud888/FishMaster/HEAD/FishMaster/FishMaster/Assets/Fish/';

async function downloadBuffer(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Antigravity' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function buildSpeciesSheet(entry) {
  const indices = Array.from({ length: FRAME_COUNT }, (_, i) =>
    Math.min(entry.total - 1, Math.floor((i * entry.total) / FRAME_COUNT))
  );

  const frames = [];
  for (const idx of indices) {
    const fileName = `${entry.prefix}_${idx}.png`;
    const url = BASE_URL + encodeURIComponent(fileName);
    const buf = await downloadBuffer(url);
    const png = PNG.sync.read(buf);
    frames.push(png);
  }

  // 统一单元格宽高为 8 帧中的最大尺寸，确保逐帧居中无抖动
  const cellW = Math.max(...frames.map((f) => f.width));
  const cellH = Math.max(...frames.map((f) => f.height));

  const sheet = new PNG({ width: cellW * FRAME_COUNT, height: cellH });
  for (let i = 0; i < FRAME_COUNT; i++) {
    const f = frames[i];
    const ox = i * cellW + Math.floor((cellW - f.width) * 0.5);
    const oy = Math.floor((cellH - f.height) * 0.5);
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const si = (y * f.width + x) * 4;
        const di = ((oy + y) * sheet.width + (ox + x)) * 4;
        sheet.data[di] = f.data[si];
        sheet.data[di + 1] = f.data[si + 1];
        sheet.data[di + 2] = f.data[si + 2];
        sheet.data[di + 3] = f.data[si + 3];
      }
    }
  }

  const sheetPath = path.join(SPRITE_DIR, `sheet_${entry.id}.png`);
  fs.writeFileSync(sheetPath, PNG.sync.write(sheet));

  // 同时保存第 0 帧作为图鉴静态清晰预览与阴影烘焙底图
  const thumbPath = path.join(SPRITE_DIR, `${entry.id}.png`);
  fs.writeFileSync(thumbPath, PNG.sync.write(frames[0]));

  console.log(`Built ${entry.id}: ${FRAME_COUNT} frames, cell=${cellW}x${cellH}, sheet=${sheet.width}x${sheet.height}`);
  return { id: entry.id, frames: FRAME_COUNT, cellW, cellH };
}

async function main() {
  const meta = {};
  // 并发 3 个物种打包，兼顾速度与稳定性
  for (let i = 0; i < SPECIES_MAP.length; i += 3) {
    const chunk = SPECIES_MAP.slice(i, i + 3);
    const results = await Promise.all(chunk.map((e) => buildSpeciesSheet(e)));
    for (const r of results) {
      meta[r.id] = r;
    }
  }

  fs.writeFileSync(path.join(SPRITE_DIR, 'sheets_meta.json'), JSON.stringify(meta, null, 2));
  console.log('ALL 12 3D ANIMATED FISH SPRITESHEETS BUILT SUCCESSFULLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
