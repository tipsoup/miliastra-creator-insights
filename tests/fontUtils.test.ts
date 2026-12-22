// @ts-expect-error node:fs is available in Vitest Node runtime
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clampFontSizePx, extractFontDisplayName } from '../src/ui/fontUtils';

function buildMinimalSfntWithName(familyName: string): ArrayBuffer {
  const nameBytes = new Uint8Array(familyName.length * 2);
  for (let i = 0; i < familyName.length; i += 1) {
    const code = familyName.charCodeAt(i);
    nameBytes[i * 2] = (code >> 8) & 0xff;
    nameBytes[i * 2 + 1] = code & 0xff;
  }

  // Offset table (12) + 1 table record (16) = 28
  // Name table: header (6) + 1 NameRecord (12) + string bytes
  const nameTableOffset = 28;
  const stringStorageOffset = 18;
  const nameTableLength = stringStorageOffset + nameBytes.length;
  const buf = new ArrayBuffer(nameTableOffset + nameTableLength);
  const view = new DataView(buf);

  // SFNT header: 0x00010000, numTables = 1
  view.setUint32(0, 0x00010000, false);
  view.setUint16(4, 1, false);

  // TableRecord 'name' (0x6e616d65)
  view.setUint32(12, 0x6e616d65, false);
  view.setUint32(20, nameTableOffset, false);
  view.setUint32(24, nameTableLength, false);

  // Name table header: format 0, count 1, stringOffset 18
  view.setUint16(nameTableOffset, 0, false);
  view.setUint16(nameTableOffset + 2, 1, false);
  view.setUint16(nameTableOffset + 4, stringStorageOffset, false);

  // NameRecord: platformId=3 (Windows), encodingId=1, langId=0x0409, nameId=1 (Family)
  const rec = nameTableOffset + 6;
  view.setUint16(rec, 3, false);
  view.setUint16(rec + 2, 1, false);
  view.setUint16(rec + 4, 0x0409, false);
  view.setUint16(rec + 6, 1, false);
  view.setUint16(rec + 8, nameBytes.length, false);
  view.setUint16(rec + 10, 0, false);

  new Uint8Array(buf, nameTableOffset + stringStorageOffset).set(nameBytes);
  return buf;
}

describe('fontUtils', () => {
  it('clamps font size between 11 and 17 px with 13px default', () => {
    expect(clampFontSizePx(undefined)).toBe(13);
    expect(clampFontSizePx(Number.NaN)).toBe(13);
    expect(clampFontSizePx(8)).toBe(11);
    expect(clampFontSizePx(15.4)).toBe(15);
    expect(clampFontSizePx(24)).toBe(17);
  });

  it('extracts family name from SFNT name table and falls back cleanly for WOFF2', () => {
    const sfnt = buildMinimalSfntWithName('LXGW WenKai');
    expect(extractFontDisplayName(sfnt, 'lxgw.ttf')).toBe('LXGW WenKai');

    const emptyBuf = new ArrayBuffer(16);
    expect(extractFontDisplayName(emptyBuf, 'JetBrainsMono-Regular.woff2')).toBe(
      'JetBrainsMono-Regular'
    );
  });

  it('keeps html root font-size bound to --font-size-base without html, body 1rem override', () => {
    const globalCss = readFileSync(
      new URL('../src/ui/styles/global.css', import.meta.url),
      'utf8'
    );
    expect(globalCss).toMatch(/html\s*\{[^}]*font-size:\s*var\(--font-size-base,\s*13px\);/s);
    expect(globalCss).not.toMatch(/html,\s*body\s*\{[^}]*font-size:\s*1rem;/s);
  });
});
