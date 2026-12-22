import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size;
  const aa = 1.2 / scale;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / scale;
      const v = (y + 0.5) / scale;
      const cx = u - 0.5;
      const cy = v - 0.5;

      // Rounded square background
      const bgDist = sdRoundedBox(cx, cy, 0.44, 0.44, 0.14);
      const bgAlpha = 1 - smoothstep(-aa, aa, bgDist);

      // Deep cosmic indigo-to-violet gradient
      const gradT = clamp(0.58 * u + 0.42 * v, 0, 1);
      let r = 46 * (1 - gradT) + 99 * gradT;
      let g = 54 * (1 - gradT) + 102 * gradT;
      let b = 138 * (1 - gradT) + 241 * gradT;

      // Subtle inner highlight ring
      const innerHighlight = (1 - smoothstep(0, 0.08, Math.abs(bgDist + 0.02))) * 0.16;
      r = r + (255 - r) * innerHighlight;
      g = g + (255 - g) * innerHighlight;
      b = b + (255 - b) * innerHighlight;

      // Tilted celestial orbital ring (-24 deg)
      const angle = -24 * (Math.PI / 180);
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const rx = cx * cosA - (cy - 0.008) * sinA;
      const ry = cx * sinA + (cy - 0.008) * cosA;
      const ellipseA = 0.36;
      const ellipseB = 0.15;
      const ellipseNorm = Math.hypot(rx / ellipseA, ry / ellipseB);
      // Approximate signed distance to ellipse perimeter
      const ellipseGrad = Math.hypot(rx / (ellipseA * ellipseA), ry / (ellipseB * ellipseB)) || 1;
      const ellipseDist = Math.abs(ellipseNorm - 1) * (ellipseNorm / ellipseGrad);
      const ringAlpha = (1 - smoothstep(0.016 - aa, 0.016 + aa, ellipseDist)) * 0.85;

      // Crisp curved 4-point star centered at (0, 0)
      const starRadius = 0.31;
      const starMetric =
        Math.pow(Math.abs(cx) / starRadius, 0.56) +
        Math.pow(Math.abs(cy) / starRadius, 0.56);
      const starAlpha = 1 - smoothstep(0.96 - aa * 3.5, 0.96 + aa * 3.5, starMetric);

      // Small warm starlight dot at top-right
      const dotDist = Math.hypot(u - 0.755, v - 0.255) - 0.042;
      const dotAlpha = 1 - smoothstep(-aa, aa, dotDist);

      const fgMask = clamp(Math.max(starAlpha, ringAlpha, dotAlpha), 0, 1);
      // Star is crisp white, orbital ring soft indigo-white, accent dot warm gold-white
      let fr = 255;
      let fg = 255;
      let fb = 255;
      if (dotAlpha >= starAlpha && dotAlpha >= ringAlpha) {
        fr = 254;
        fg = 243;
        fb = 199;
      } else if (ringAlpha > starAlpha) {
        fr = 224;
        fg = 231;
        fb = 255;
      }

      const outR = Math.round(r * (1 - fgMask) + fr * fgMask);
      const outG = Math.round(g * (1 - fgMask) + fg * fgMask);
      const outB = Math.round(b * (1 - fgMask) + fb * fgMask);
      const outA = Math.round(bgAlpha * 255);

      const idx = (y * size + x) * 4;
      rgba[idx] = outR;
      rgba[idx + 1] = outG;
      rgba[idx + 2] = outB;
      rgba[idx + 3] = outA;
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

export function generateAllIcons(outDir = resolve(process.cwd(), 'public', 'icons')) {
  mkdirSync(outDir, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    writeFileSync(resolve(outDir, `${size}.png`), renderIcon(size));
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  generateAllIcons();
  console.log('Generated extension icons in public/icons/');
}
