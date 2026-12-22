import type { FontPreset } from '../core/types';
import { getCustomFont } from '../storage/db';

const SYSTEM_FALLBACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";

const CUSTOM_FONT_FACE_NAME = 'MCI-UserCustomFont';
let loadedFontTimestamp = 0;

export function clampFontSizePx(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 13;
  return Math.min(17, Math.max(11, Math.round(raw)));
}

export function sanitizeFontFamily(raw: string): string {
  const cleaned = raw.replace(/[;{}<>"'\\]/g, '').trim().slice(0, 80);
  if (!cleaned) return SYSTEM_FALLBACK;
  return `'${cleaned}', ${SYSTEM_FALLBACK}`;
}

export function resolveFontCss(preset: FontPreset = 'system', custom = ''): string {
  switch (preset) {
    case 'mono':
      return "'JetBrains Mono', 'Cascadia Code', 'Consolas', 'PingFang SC', monospace";
    case 'serif':
      return "'Noto Serif SC', 'Songti SC', 'SimSun', Georgia, serif";
    case 'custom':
      return `'${CUSTOM_FONT_FACE_NAME}', ${custom ? sanitizeFontFamily(custom) : SYSTEM_FALLBACK}`;
    case 'system':
    default:
      return SYSTEM_FALLBACK;
  }
}

function decodeUtf16Be(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = (bytes[i] << 8) | bytes[i + 1];
    if (code > 0) out += String.fromCharCode(code);
  }
  return out.trim();
}

function decodeAscii(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const c = bytes[i];
    if (c >= 0x20 && c <= 0x7e) out += String.fromCharCode(c);
  }
  return out.trim();
}

/**
 * Extract the human-readable font family name from an SFNT (TTF/OTF) `name` table.
 * Falls back to the cleaned filename for compressed containers (e.g. WOFF/WOFF2).
 */
export function extractFontDisplayName(buf: ArrayBuffer, fallbackFileName = ''): string {
  const cleanFallback = fallbackFileName
    .replace(/\.(ttf|otf|woff2?|ttc)$/i, '')
    .trim()
    .slice(0, 80);

  try {
    if (buf.byteLength < 12) return cleanFallback;
    const view = new DataView(buf);
    const sfntTag = view.getUint32(0, false);
    const isSfnt =
      sfntTag === 0x00010000 ||
      sfntTag === 0x4f54544f || // OTTO
      sfntTag === 0x74727565; // true
    if (!isSfnt) return cleanFallback;

    const numTables = view.getUint16(4, false);
    if (12 + numTables * 16 > buf.byteLength) return cleanFallback;

    let nameTableOffset = 0;
    let nameTableLength = 0;
    for (let i = 0; i < numTables; i += 1) {
      const recOff = 12 + i * 16;
      const tag = view.getUint32(recOff, false);
      if (tag === 0x6e616d65) {
        // 'name'
        nameTableOffset = view.getUint32(recOff + 8, false);
        nameTableLength = view.getUint32(recOff + 12, false);
        break;
      }
    }

    if (!nameTableOffset || nameTableOffset + 6 > buf.byteLength) {
      return cleanFallback;
    }

    const count = view.getUint16(nameTableOffset + 2, false);
    const stringStorageOffset = nameTableOffset + view.getUint16(nameTableOffset + 4, false);
    const maxEnd = Math.min(buf.byteLength, nameTableOffset + nameTableLength);

    let bestUnicode16 = '';
    let bestUnicode1 = '';
    let bestUnicode4 = '';
    let bestMac1 = '';

    for (let i = 0; i < count; i += 1) {
      const rec = nameTableOffset + 6 + i * 12;
      if (rec + 12 > maxEnd) break;
      const platformId = view.getUint16(rec, false);
      const nameId = view.getUint16(rec + 6, false);
      const len = view.getUint16(rec + 8, false);
      const off = view.getUint16(rec + 10, false);
      if (nameId !== 1 && nameId !== 4 && nameId !== 16) continue;
      const strStart = stringStorageOffset + off;
      if (len <= 0 || strStart + len > maxEnd) continue;
      const bytes = new Uint8Array(buf, strStart, len);

      if (platformId === 3 || platformId === 0) {
        const val = decodeUtf16Be(bytes);
        if (!val) continue;
        if (nameId === 16 && !bestUnicode16) bestUnicode16 = val;
        else if (nameId === 1 && !bestUnicode1) bestUnicode1 = val;
        else if (nameId === 4 && !bestUnicode4) bestUnicode4 = val;
      } else if (platformId === 1 && nameId === 1 && !bestMac1) {
        const val = decodeAscii(bytes);
        if (val) bestMac1 = val;
      }
    }

    const picked = (bestUnicode16 || bestUnicode1 || bestUnicode4 || bestMac1 || cleanFallback)
      .replace(/[;{}<>"'\\]/g, '')
      .trim()
      .slice(0, 80);
    return picked || cleanFallback;
  } catch {
    return cleanFallback;
  }
}

export function applyFontSetting(
  preset: FontPreset = 'system',
  custom = '',
  fontSizePx = 13
): void {
  const root = document.documentElement;
  root.style.setProperty('--font-sans', resolveFontCss(preset, custom));
  const clamped = clampFontSizePx(fontSizePx);
  root.style.setProperty('--font-size-base', `${clamped}px`);
  root.style.setProperty('--font-scale', (clamped / 13).toFixed(4));
  try {
    localStorage.setItem('mci_font_size_px', String(clamped));
  } catch {
    // ignore storage errors
  }
}

export async function loadAndApplyFontSetting(
  preset: FontPreset = 'system',
  custom = '',
  fontSizePx = 13
): Promise<void> {
  // Apply synchronously first so switching back to system/mono/serif or resizing never lags
  applyFontSetting(preset, custom, fontSizePx);
  if (preset !== 'custom') {
    return;
  }

  try {
    const rec = await getCustomFont();
    if (rec && rec.data) {
      if (loadedFontTimestamp !== rec.updatedAt && typeof FontFace !== 'undefined') {
        const face = new FontFace(CUSTOM_FONT_FACE_NAME, rec.data);
        await face.load();
        document.fonts.add(face);
        loadedFontTimestamp = rec.updatedAt;
      }
      document.documentElement.style.setProperty(
        '--font-sans',
        `'${CUSTOM_FONT_FACE_NAME}', ${custom ? sanitizeFontFamily(custom) : SYSTEM_FALLBACK}`
      );
      return;
    }
  } catch {
    // Fallback cleanly to system/named font if uploaded font fails to parse
  }

  applyFontSetting(custom ? 'custom' : 'system', custom, fontSizePx);
}
