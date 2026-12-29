// Generate XWordRadar PNG icons: multiple radar rings + sweep sector + central "T" for Text.
// Pure Node.js (zlib + CRC32), 4x4 supersampling for crisp edges.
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

// Signed distance to rounded rectangle centered at (0,0)
function sdRoundedRect(x, y, w, h, r) {
  const qx = Math.abs(x) - w / 2 + r;
  const qy = Math.abs(y) - h / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

const SWEEP_START = -Math.PI * 0.42; // ~ -76 deg
const SWEEP_END = Math.PI * 0.08;    // ~ +14 deg

// Three distinct hues: cyan radar rings, emerald sweep sector, amber "T" (Text).
const RING = [56, 189, 248];   // #38bdf8
const SWEEP = [52, 211, 153];  // #34d399
const SWEEP_EDGE = [110, 231, 183]; // #6ee7b7
const TEXT = [250, 204, 21];   // #facc15

function sample(x, y, size) {
  const half = size / 2;
  const px = x - half;
  const py = y - half;
  const S = size;
  const R = S * 0.44; // radar outer radius
  const bgDist = sdRoundedRect(px, py, S * 0.96, S * 0.96, S * 0.22);
  if (bgDist > 0.5) return [0, 0, 0, 0];

  // Dark navy rounded-square background with gentle vertical gradient
  const t = Math.max(0, Math.min(1, y / S));
  let R_ = Math.round(12 + 18 * t);
  let G_ = Math.round(22 + 22 * t);
  let B_ = Math.round(42 + 28 * t);
  let A = 255;

  const dist = Math.hypot(px, py);
  const norm = dist / R;
  const angle = Math.atan2(py, px);
  const stroke = Math.max(S * 0.026, 1.15);

  const blend = (base, color, alpha) => [
    Math.round(base[0] * (1 - alpha) + color[0] * alpha),
    Math.round(base[1] * (1 - alpha) + color[1] * alpha),
    Math.round(base[2] * (1 - alpha) + color[2] * alpha)
  ];
  let cur = [R_, G_, B_];

  // Radar sweep sector (emerald translucent wedge) inside outer ring
  if (norm < 0.94 && angle >= SWEEP_START && angle <= SWEEP_END) {
    const grad = 0.32 + 0.24 * ((angle - SWEEP_START) / (SWEEP_END - SWEEP_START));
    cur = blend(cur, SWEEP, grad);
  }
  // Bright leading edge of the sweep
  if (norm < 0.92 && Math.abs(angle - SWEEP_END) < stroke / (dist + 1)) {
    cur = SWEEP_EDGE;
  }

  // Multiple concentric radar rings (cyan)
  const rings = [0.42, 0.70, 0.94];
  for (const rr of rings) {
    if (Math.abs(dist - R * rr) < stroke / 2) {
      cur = blend(cur, RING, rr === 0.94 ? 0.95 : 0.85);
    }
  }

  // Crosshair axes (subtle cyan)
  if (norm > 0.34 && norm < 0.92 && (Math.abs(px) < stroke / 3 || Math.abs(py) < stroke / 3)) {
    cur = blend(cur, RING, 0.35);
  }

  // Center disc with cyan border, containing bold amber "T" (Text)
  const centerR = R * 0.33;
  if (dist < centerR + stroke / 2) {
    if (Math.abs(dist - centerR) < stroke / 2) {
      cur = RING;
    } else {
      cur = [9, 18, 35];
      // T glyph: horizontal bar + vertical stem
      const barY = -centerR * 0.30;
      const barHalfH = centerR * 0.22;
      const barHalfW = centerR * 0.68;
      const stemHalfW = centerR * 0.22;
      const stemTop = barY - barHalfH;
      const stemBottom = centerR * 0.62;
      const inBar = Math.abs(py - barY) < barHalfH && Math.abs(px) < barHalfW;
      const inStem = Math.abs(px) < stemHalfW && py >= stemTop && py < stemBottom;
      if (inBar || inStem) cur = TEXT;
    }
  }
  [R_, G_, B_] = cur;
  return [R_, G_, B_, A];
}

function renderIcon(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const SS = 4;
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS, size);
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
        }
      }
      const n = SS * SS;
      const p = rowStart + 1 + x * 4;
      if (a > 0) {
        raw[p] = Math.round(r / a);
        raw[p + 1] = Math.round(g / a);
        raw[p + 2] = Math.round(b / a);
        raw[p + 3] = Math.round(a / n);
      }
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
