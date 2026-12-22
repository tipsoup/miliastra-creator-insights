import { describe, expect, it } from 'vitest';
import { sanitizeAssetUrl } from '../src/core/assetUrl';

describe('sanitizeAssetUrl', () => {
  it('accepts valid HTTPS URLs and upgrades official HTTP CDN URLs', () => {
    expect(sanitizeAssetUrl('https://act-upload.mihoyo.com/ugc/cover.png')).toBe(
      'https://act-upload.mihoyo.com/ugc/cover.png'
    );
    expect(sanitizeAssetUrl('http://img-static.hoyoverse.com/avatar.jpg')).toBe(
      'https://img-static.hoyoverse.com/avatar.jpg'
    );
    expect(sanitizeAssetUrl('http://bbs-static.miyoushe.com/icon.png')).toBe(
      'https://bbs-static.miyoushe.com/icon.png'
    );
  });

  it('rejects dangerous schemes and non-official HTTP URLs', () => {
    expect(sanitizeAssetUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeAssetUrl('data:image/png;base64,AAAA')).toBeUndefined();
    expect(sanitizeAssetUrl('blob:https://example.com/123')).toBeUndefined();
    expect(sanitizeAssetUrl('file:///etc/passwd')).toBeUndefined();
    expect(sanitizeAssetUrl('http://example.com/cover.png')).toBeUndefined();
    expect(sanitizeAssetUrl('')).toBeUndefined();
    expect(sanitizeAssetUrl(null)).toBeUndefined();
  });
});
