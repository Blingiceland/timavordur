// Generates the PWA icons in public/icons without any image library: a clock
// face (hands at 19:00 — the evening shift) on the brand colour, written as PNG.
//   node scripts/make-icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = join(process.cwd(), "public", "icons");
const BRAND = [0x6c, 0x63, 0xff];
const WHITE = [0xff, 0xff, 0xff];

// ── PNG writer ───────────────────────────────────────────────────────────────
const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ── Geometry (unit square, y down) ───────────────────────────────────────────
const dist = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
};
const inRoundedSquare = (x, y, r) => {
  const cx = Math.min(Math.max(x, r), 1 - r), cy = Math.min(Math.max(y, r), 1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
};
// Hands at 19:00: hour hand towards 7 o'clock, minute hand straight up.
const hourAngle = (210 * Math.PI) / 180, minuteAngle = 0;
const hand = (angle, len) => [0.5 + Math.sin(angle) * len, 0.5 - Math.cos(angle) * len];
const [hx, hy] = hand(hourAngle, 0.16);
const [mx, my] = hand(minuteAngle, 0.23);
function glyph(x, y) {
  const d = Math.hypot(x - 0.5, y - 0.5);
  if (d <= 0.345 && d >= 0.285) return true; // ring
  if (d <= 0.045) return true; // centre dot
  if (dist(x, y, 0.5, 0.5, hx, hy) <= 0.028) return true;
  if (dist(x, y, 0.5, 0.5, mx, my) <= 0.024) return true;
  return false;
}

/** Render with 4×4 supersampling. bg: "rounded" | "square" | null (transparent). */
function render(size, bg) {
  const out = Buffer.alloc(size * size * 4);
  const SS = 4, step = 1 / (size * SS);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bgCover = 0, fgCover = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = (px + (sx + 0.5) / SS) * (1 / size), y = (py + (sy + 0.5) / SS) * (1 / size);
        const inBg = bg === "square" ? true : bg === "rounded" ? inRoundedSquare(x, y, 0.22) : false;
        if (inBg) bgCover++;
        if (glyph(x, y) && (bg === null || inBg)) fgCover++;
      }
      void step;
      const n = SS * SS;
      const a = (bg === null ? fgCover : bgCover) / n;
      const f = fgCover / n;
      const base = bg === null ? WHITE : BRAND;
      const o = (py * size + px) * 4;
      // colour = brand blended towards white by the glyph coverage
      out[o] = Math.round(base[0] + (WHITE[0] - base[0]) * (bg === null ? 1 : f));
      out[o + 1] = Math.round(base[1] + (WHITE[1] - base[1]) * (bg === null ? 1 : f));
      out[o + 2] = Math.round(base[2] + (WHITE[2] - base[2]) * (bg === null ? 1 : f));
      out[o + 3] = Math.round(a * 255);
    }
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
const files = [
  ["icon-192.png", 192, "rounded"],
  ["icon-512.png", 512, "rounded"],
  ["icon-512-maskable.png", 512, "square"],
  ["apple-touch-icon.png", 180, "square"],
  ["badge-96.png", 96, null],
];
for (const [name, size, bg] of files) {
  writeFileSync(join(OUT, name), png(size, render(size, bg)));
  console.log("wrote", name);
}
