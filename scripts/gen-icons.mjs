// Generate XWordRadar PNG icons (radar motif) with zero external dependencies.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function renderIcon(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.46;
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      const norm = dist / r;
      let R = 15, G = 23, B = 42, A = 255;
      if (norm <= 1) {
        // Dark navy gradient disc
        R = Math.round(18 + 16 * (y / size));
        G = Math.round(30 + 20 * (y / size));
        B = Math.round(54 + 24 * (y / size));
        const ring1 = Math.abs(norm - 0.34) < 0.045;
        const ring2 = Math.abs(norm - 0.68) < 0.045;
        const border = Math.abs(norm - 0.96) < 0.045;
        // Diagonal radar sweep
        const angle = Math.atan2(dy, dx);
        const sweep = angle > -0.75 && angle < 0.15;
        if (sweep && norm < 0.94) {
          R += 6; G += 34; B += 46;
        }
        if (ring1 || ring2 || border) {
          R = 56; G = 189; B = 248;
          A = border ? 235 : 215;
        }
        // Central glowing dot
        if (norm < 0.14) {
          R = 56; G = 189; B = 248; A = 255;
        }
        // Target blip
        const bx = cx + r * 0.42, by = cy - r * 0.38;
        if (Math.hypot(x + 0.5 - bx, y + 0.5 - by) < size * 0.055) {
          R = 244; G = 63; B = 94; A = 255;
        }
      } else {
        A = 0;
      }
      const p = rowStart + 1 + x * 4;
      raw[p] = R; raw[p + 1] = G; raw[p + 2] = B; raw[p + 3] = A;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(outDir, `icon${size}.png`), renderIcon(size));
}
console.log('Icons generated: 16, 32, 48, 128');
