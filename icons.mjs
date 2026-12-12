// Minimal PNG writer, so the app ships real icons with no image tooling and no
// dependencies. Node's zlib does the compression; the rest is the PNG container.

import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** rgba: Uint8Array of size*size*4. Returns a PNG buffer. */
export function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

/**
 * The app icon: a barbell on the app's dark panel colour.
 * `inset` shrinks the glyph for maskable icons, whose outer ~20% can be cropped.
 */
export function barbellIcon(size, { bg = '#0f1115', fg = '#4f9cf9', inset = 0 } = {}) {
  const rgba = new Uint8Array(size * size * 4);
  const [fr, fg_, fb] = hex(fg);

  // bg: null leaves it transparent — an Android adaptive icon draws its
  // foreground over a separately declared background layer.
  if (bg !== null) {
    const [br, bg_, bb] = hex(bg);
    for (let i = 0; i < size * size; i++) {
      rgba[i * 4] = br; rgba[i * 4 + 1] = bg_; rgba[i * 4 + 2] = bb; rgba[i * 4 + 3] = 255;
    }
  }

  const put = (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    rgba[i] = fr; rgba[i + 1] = fg_; rgba[i + 2] = fb; rgba[i + 3] = 255;
  };

  // Work in 0..1 space, scaled by the safe area, then mapped to pixels.
  const scale = 1 - inset * 2;
  const M = (v) => Math.round((inset + v * scale) * size);

  const rect = (x0, y0, x1, y1) => {
    for (let y = M(y0); y < M(y1); y++) for (let x = M(x0); x < M(x1); x++) put(x, y);
  };

  // bar
  rect(0.14, 0.470, 0.86, 0.530);
  // inner plates
  rect(0.270, 0.310, 0.355, 0.690);
  rect(0.645, 0.310, 0.730, 0.690);
  // outer plates
  rect(0.160, 0.370, 0.235, 0.630);
  rect(0.765, 0.370, 0.840, 0.630);
  // collars
  rect(0.355, 0.430, 0.395, 0.570);
  rect(0.605, 0.430, 0.645, 0.570);

  return encodePng(size, rgba);
}

export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <rect width="100" height="100" rx="22" fill="#0f1115"/>
  <g fill="#4f9cf9">
    <rect x="14" y="47" width="72" height="6" rx="2"/>
    <rect x="27" y="31" width="8.5" height="38" rx="2"/>
    <rect x="64.5" y="31" width="8.5" height="38" rx="2"/>
    <rect x="16" y="37" width="7.5" height="26" rx="2"/>
    <rect x="76.5" y="37" width="7.5" height="26" rx="2"/>
    <rect x="35.5" y="43" width="4" height="14"/>
    <rect x="60.5" y="43" width="4" height="14"/>
  </g>
</svg>
`;
