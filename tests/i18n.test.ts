// @ts-expect-error node:fs is available in Vitest Node runtime
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_LOCALE_CODES, getRegionLabel, getUserMetricLabel, t } from '../src/i18n';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';
import { fr } from '../src/i18n/fr';
import { ja } from '../src/i18n/ja';
import { ko } from '../src/i18n/ko';
import { pt } from '../src/i18n/pt';
import { ru } from '../src/i18n/ru';
import { zhCN } from '../src/i18n/zh-CN';
import { zhTW } from '../src/i18n/zh-TW';

describe('i18n dictionaries', () => {
  it('has 100% key parity across all 10 locales', () => {
    const baseKeys = Object.keys(zhCN).sort();
    expect(Object.keys(zhTW).sort()).toEqual(baseKeys);
    expect(Object.keys(en).sort()).toEqual(baseKeys);
    expect(Object.keys(ja).sort()).toEqual(baseKeys);
    expect(Object.keys(ko).sort()).toEqual(baseKeys);
    expect(Object.keys(ru).sort()).toEqual(baseKeys);
    expect(Object.keys(fr).sort()).toEqual(baseKeys);
    expect(Object.keys(de).sort()).toEqual(baseKeys);
    expect(Object.keys(es).sort()).toEqual(baseKeys);
    expect(Object.keys(pt).sort()).toEqual(baseKeys);
  });

  it('preserves nonempty labels and interpolation parameters in every language', () => {
    const fields = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(zhCN) as Array<keyof typeof zhCN>) {
      for (const locale of ALL_LOCALE_CODES) {
        const text = t(locale, key);
        expect(text.trim(), locale + '.' + key).not.toBe('');
        expect(fields(text), locale + '.' + key).toEqual(fields(zhCN[key]));
      }
    }
  });

  it('labels the issue link in every supported language', () => {
    expect(t('zh-CN', 'reportIssue')).toBe('反馈问题');
    expect(t('en', 'reportIssue')).toBe('Report an issue');
    for (const locale of ALL_LOCALE_CODES) {
      const label = t(locale, 'reportIssue').trim();
      expect(label).not.toBe('');
      if (locale !== 'en') expect(label).not.toBe(t('en', 'reportIssue'));
    }
  });

  it('resolves multi-region labels and localized strings cleanly', () => {
    expect(getRegionLabel('os_usa', 'en')).toBe('America');
    expect(getRegionLabel('os_euro', 'ru')).toBe('Европа');
    expect(getRegionLabel('os_cht', 'zh-TW')).toBe('港澳台服');
    expect(getUserMetricLabel('METRIC_USER_TYPE_STAGE_TOTAL', 'ja')).toBe('ステージ総数');
    expect(t('ko', 'localOnlyFooter')).toBe('로컬에만 저장됨');
    expect(t('zh-CN', 'inPageLinkLabel')).toBe('数据面板');
    expect(t('fr', 'appName')).toBe('Paradisia milliastral · Analytique');
    expect(t('zh-CN', 'delay600Default')).toBe('600 ms (默认)');
    expect(t('en', 'delay600Default')).toBe('600 ms (Default)');
    expect(t('zh-CN', 'syncNoChange')).toBe('已是最新，暂无更新');
    expect(t('en', 'syncNoChange')).toBe('Up to date, no new data');
    expect(t('zh-CN', 'fullModeTipTitle')).toBe('当前处于精简模式');
    expect(t('en', 'fullModeTipTitle')).toBe('Minimal Mode Active');
    expect(t('zh-CN', 'pinnedStagesTitle')).toBe('已固定奇域');
    expect(t('en', 'pinnedStagesTitle')).toBe('Pinned Stages');
    expect(t('zh-CN', 'creditsColRole')).toBe('用途');
    expect(t('en', 'creditsColRole')).toBe('Role');
  });

  it('avoids legacy panel wording and omits pinyin in non-Chinese search placeholders', () => {
    const legacyTerm = '\u770b\u677f';
    for (const val of Object.values(zhCN)) {
      expect(val).not.toContain(legacyTerm);
    }
    for (const val of Object.values(zhTW)) {
      expect(val).not.toContain(legacyTerm);
    }
    for (const loc of ['en', 'ja', 'ko', 'ru', 'fr', 'de', 'es', 'pt'] as const) {
      expect(t(loc, 'pinyinSearchPlaceholder').toLowerCase()).not.toContain('pinyin');
    }
  });

  it('includes complete Chrome _locales messages for all extension languages', () => {
    const codes = ['zh_CN', 'zh_TW', 'en', 'ja', 'ko', 'ru', 'fr', 'de', 'es', 'pt_BR', 'pt_PT'];
    for (const code of codes) {
      const fileUrl = new URL(`../public/_locales/${code}/messages.json`, import.meta.url);
      expect(existsSync(fileUrl), `Missing _locales/${code}/messages.json`).toBe(true);
      const data = JSON.parse(readFileSync(fileUrl, 'utf8'));
      expect(data.extName?.message?.trim()).toBeTruthy();
      expect(data.extShortName?.message?.trim()).toBeTruthy();
      expect(data.extDescription?.message?.trim()).toBeTruthy();
    }
  });
});
