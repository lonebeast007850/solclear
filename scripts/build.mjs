import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(import.meta.dirname, '..');

// Minimal pure-Node valid PNG icon generator (emerald-violet SolClear badge)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makeIconPng(size) {
  const rows = [];
  const r = size * 0.22;
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (size * 2);
      const R = Math.round(5 + t * (109 - 5));
      const G = Math.round(150 + t * (40 - 150));
      const B = Math.round(105 + t * (217 - 105));
      // Rounded square mask + clean crisp inner shield ring
      const dx = Math.max(r - x, 0, x - (size - 1 - r));
      const dy = Math.max(r - y, 0, y - (size - 1 - r));
      const inside = dx * dx + dy * dy <= r * r;
      const cx = (x - size / 2) / (size / 2);
      const cy = (y - size / 2) / (size / 2);
      const dist = Math.hypot(cx, cy);
      const isRing = dist > 0.34 && dist < 0.52;
      const idx = 1 + x * 4;
      if (!inside) {
        row[idx] = 0; row[idx + 1] = 0; row[idx + 2] = 0; row[idx + 3] = 0;
      } else if (isRing) {
        row[idx] = 255; row[idx + 1] = 255; row[idx + 2] = 255; row[idx + 3] = 255;
      } else {
        row[idx] = R; row[idx + 1] = G; row[idx + 2] = B; row[idx + 3] = 255;
      }
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = zlib.deflateSync(Buffer.concat(rows));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const iconsDir = path.join(ROOT, 'extension', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });
for (const sz of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(iconsDir, `icon${sz}.png`), makeIconPng(sz));
}

const sharedOpts = {
  bundle: true,
  minify: true,
  sourcemap: false,
  platform: 'browser',
  target: ['es2020'],
  define: {
    global: 'globalThis',
    'process.env.NODE_ENV': '"production"',
  },
  inject: [path.join(ROOT, 'scripts', 'buffer-shim.js')],
};

await esbuild.build({
  ...sharedOpts,
  entryPoints: [path.join(ROOT, 'src', 'web', 'app.js')],
  outfile: path.join(ROOT, 'site', 'app.bundle.js'),
});

await esbuild.build({
  ...sharedOpts,
  entryPoints: [path.join(ROOT, 'src', 'extension', 'popup.js')],
  outfile: path.join(ROOT, 'extension', 'popup.bundle.js'),
});

console.log('Built SolClear web bundle + Chrome extension bundle + PNG icons cleanly.');
