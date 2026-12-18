// 原稿用紙のマス目をかたどったアイコンを作る: node tools/icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [181, 69, 43], PAPER = [255, 253, 248], INK = [181, 69, 43], FILL = [42, 38, 34];

// 紙の上に 3×3 のマス目。右上の 1 マスだけ塗る（書き始めの印）
function color(x, y) {
  const m = 0.2, cell = (1 - 2 * m) / 3, w = 0.022;
  if (x < m - 0.04 || x > 1 - m + 0.04 || y < m - 0.04 || y > 1 - m + 0.04) return BG;
  if (x < m || x > 1 - m || y < m || y > 1 - m) return PAPER;
  const gx = (x - m) / cell, gy = (y - m) / cell;
  const ix = Math.min(2, Math.floor(gx)), iy = Math.min(2, Math.floor(gy));
  const near = (g) => Math.abs(g - Math.round(g)) * cell < w;
  if (near(gx) || near(gy)) return INK;
  if (ix === 2 && iy === 0) return FILL;
  return PAPER;
}

function png(size) {
  const S = 4; // 1画素を 4×4 に分けて縁をなめらかにする
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let i = 0; i < S * S; i++) {
        color((x + ((i % S) + 0.5) / S) / size, (y + (Math.floor(i / S) + 0.5) / S) / size).forEach((v, k) => { sum[k] += v; });
      }
      sum.forEach((v, k) => { row[1 + x * 3 + k] = Math.round(v / (S * S)); });
    }
    rows.push(row);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8; // 8bit
  head[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  writeFileSync(new URL(`../icons/${name}.png`, import.meta.url), png(size));
}
