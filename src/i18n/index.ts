import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { ja } from './ja';
import { ko } from './ko';
import { pt } from './pt';
import { ru } from './ru';
import { zhCN, type I18nKeys } from './zh-CN';
import { zhTW } from './zh-TW';

export type { I18nKeys };

export type LocaleSetting =
  | 'auto'
  | 'zh-CN'
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'ru'
  | 'fr'
  | 'de'
  | 'es'
  | 'pt';

export type ResolvedLocale =
  | 'zh-CN'
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'ru'
  | 'fr'
  | 'de'
  | 'es'
  | 'pt';

export const ALL_LOCALE_CODES: ResolvedLocale[] = [
  'zh-CN',
  'zh-TW',
  'en',
  'ja',
  'ko',
  'ru',
  'fr',
  'de',
  'es',
  'pt',
];

const DICTS: Record<ResolvedLocale, Record<I18nKeys, string>> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  ja,
  ko,
  ru,
  fr,
  de,
  es,
  pt,
};

const REGION_LABELS: Record<string, Partial<Record<ResolvedLocale, string>>> = {
  cn_gf01: {
    'zh-CN': '天空岛',
    'zh-TW': '天空島',
    en: 'Celestia (CN)',
    ja: '天空の島 (CN)',
    ko: '셀레스티아 (CN)',
    ru: 'Селестия (CN)',
    fr: 'Celestia (CN)',
    de: 'Celestia (CN)',
    es: 'Celestia (CN)',
    pt: 'Celestia (CN)',
  },
  cn_qd01: {
    'zh-CN': '世界树',
    'zh-TW': '世界樹',
    en: 'Irminsul (CN)',
    ja: '世界樹 (CN)',
    ko: '세계수 (CN)',
    ru: 'Ирминсуль (CN)',
    fr: 'Irminsul (CN)',
    de: 'Irminsul (CN)',
    es: 'Irminsul (CN)',
    pt: 'Irminsul (CN)',
  },
  os_usa: {
    'zh-CN': '美服',
    'zh-TW': '美服',
    en: 'America',
    ja: 'アメリカ',
    ko: '미주 서버',
    ru: 'Америка',
    fr: 'Amérique',
    de: 'Amerika',
    es: 'América',
    pt: 'América',
  },
  os_euro: {
    'zh-CN': '欧服',
    'zh-TW': '歐服',
    en: 'Europe',
    ja: 'ヨーロッパ',
    ko: '유럽 서버',
    ru: 'Европа',
    fr: 'Europe',
    de: 'Europa',
    es: 'Europa',
    pt: 'Europa',
  },
  os_asia: {
    'zh-CN': '亚服',
    'zh-TW': '亞服',
    en: 'Asia',
    ja: 'アジア',
    ko: '아시아 서버',
    ru: 'Азия',
    fr: 'Asie',
    de: 'Asien',
    es: 'Asia',
    pt: 'Ásia',
  },
  os_cht: {
    'zh-CN': '港澳台服',
    'zh-TW': '港澳台服',
    en: 'TW / HK / MO',
    ja: 'TW / HK / MO',
    ko: 'TW / HK / MO',
    ru: 'TW / HK / MO',
    fr: 'TW / HK / MO',
    de: 'TW / HK / MO',
    es: 'TW / HK / MO',
    pt: 'TW / HK / MO',
  },
};

const USER_METRIC_I18N: Record<string, Partial<Record<ResolvedLocale, string>>> = {
  METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL: {
    'zh-CN': '奇域总热度',
    'zh-TW': '奇域總熱度',
    en: 'Total Heat',
    ja: '総人気度',
    ko: '총 인기도',
    ru: 'Общая популярность',
    fr: 'Popularité totale',
    de: 'Gesamtbeliebtheit',
    es: 'Popularidad total',
    pt: 'Popularidade total',
  },
  METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK: {
    'zh-CN': '热度排名',
    'zh-TW': '熱度排名',
    en: 'Heat Rank',
    ja: '人気順位',
    ko: '인기 순위',
    ru: 'Рейтинг',
    fr: 'Classement',
    de: 'Rang',
    es: 'Clasificación',
    pt: 'Classificação',
  },
  METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE: {
    'zh-CN': '平均推荐率',
    'zh-TW': '平均推薦率',
    en: 'Avg Recommend Rate',
    ja: '平均おすすめ率',
    ko: '평균 추천율',
    ru: 'Средний рейтинг',
    fr: 'Taux de recommandation',
    de: 'Ø Empfehlungsrate',
    es: 'Tasa recomendada',
    pt: 'Taxa recomendada',
  },
  METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE: {
    'zh-CN': '游玩指数',
    'zh-TW': '遊玩指數',
    en: 'Play Index',
    ja: 'プレイ指数',
    ko: '플레이 지수',
    ru: 'Индекс игры',
    fr: 'Indice de jeu',
    de: 'Spielindex',
    es: 'Índice de juego',
    pt: 'Índice de jogo',
  },
  METRIC_USER_TYPE_STAGE_TOTAL: {
    'zh-CN': '奇域总数',
    'zh-TW': '奇域總數',
    en: 'Total Stages',
    ja: 'ステージ総数',
    ko: '전체 스테이지',
    ru: 'Всего уровней',
    fr: 'Total niveaux',
    de: 'Level gesamt',
    es: 'Total niveles',
    pt: 'Total de fases',
  },
};

const STAGE_METRIC_I18N: Record<string, Partial<Record<ResolvedLocale, string>>> = {
  METRIC_STAGE_TYPE_STAGE_HOT_SCORE: {
    'zh-CN': '奇域热度',
    'zh-TW': '奇域熱度',
    en: 'Stage Heat',
    ja: '人気度',
    ko: '인기도',
    ru: 'Популярность',
    fr: 'Popularité',
    de: 'Beliebtheit',
    es: 'Popularidad',
    pt: 'Popularidade',
  },
  METRIC_STAGE_TYPE_AVG_TIME: {
    'zh-CN': '平均游玩时长',
    'zh-TW': '平均遊玩時長',
    en: 'Avg Play Time',
    ja: '平均プレイ時間',
    ko: '평균 플레이 시간',
    ru: 'Среднее время',
    fr: 'Durée moyenne',
    de: 'Ø Spielzeit',
    es: 'Tiempo promedio',
    pt: 'Tempo médio',
  },
  METRIC_STAGE_TYPE_GOOD_RATE: {
    'zh-CN': '推荐率',
    'zh-TW': '推薦率',
    en: 'Recommend Rate',
    ja: 'おすすめ率',
    ko: '추천율',
    ru: 'Рекомендации',
    fr: 'Recommandé',
    de: 'Empfehlungsrate',
    es: 'Recomendado',
    pt: 'Recomendação',
  },
  METRIC_STAGE_TYPE_REVIEW_TOTAL: {
    'zh-CN': '评论数',
    'zh-TW': '評論數',
    en: 'Reviews',
    ja: 'レビュー数',
    ko: '리뷰 수',
    ru: 'Отзывы',
    fr: 'Avis',
    de: 'Bewertungen',
    es: 'Reseñas',
    pt: 'Avaliações',
  },
  METRIC_STAGE_TYPE_COVER_CLICK_RATE: {
    'zh-CN': '封面点击率',
    'zh-TW': '封面點擊率',
    en: 'Cover CTR',
    ja: 'カバー CTR',
    ko: '커버 CTR',
    ru: 'CTR обложки',
    fr: 'CTR couverture',
    de: 'Cover-CTR',
    es: 'CTR portada',
    pt: 'CTR da capa',
  },
  METRIC_STAGE_TYPE_ACTIVE_SCORE: {
    'zh-CN': '周活跃指数',
    'zh-TW': '週活躍指數',
    en: 'Weekly Active',
    ja: '週間アクティブ',
    ko: '주간 활성 지수',
    ru: 'Недельная активность',
    fr: 'Activité hebdo',
    de: 'Wochenaktivität',
    es: 'Actividad semanal',
    pt: 'Atividade semanal',
  },
  METRIC_STAGE_TYPE_LAST_VERSION_ACTIVE_SCORE: {
    'zh-CN': '版本活跃指数',
    'zh-TW': '版本活躍指數',
    en: 'Version Active',
    ja: 'バージョンアクティブ',
    ko: '버전 활성 지수',
    ru: 'Активность версии',
    fr: 'Activité version',
    de: 'Versionsaktivität',
    es: 'Actividad versión',
    pt: 'Atividade versão',
  },
};

export function resolveLocale(setting: LocaleSetting = 'auto'): ResolvedLocale {
  if (setting !== 'auto' && ALL_LOCALE_CODES.includes(setting)) {
    return setting;
  }
  if (typeof navigator !== 'undefined') {
    const lang = (navigator.language || '').toLowerCase();
    if (lang.includes('hant') || lang === 'zh-tw' || lang === 'zh-hk' || lang === 'zh-mo') {
      return 'zh-TW';
    }
    if (lang.startsWith('zh')) return 'zh-CN';
    if (lang.startsWith('ja')) return 'ja';
    if (lang.startsWith('ko')) return 'ko';
    if (lang.startsWith('ru')) return 'ru';
    if (lang.startsWith('fr')) return 'fr';
    if (lang.startsWith('de')) return 'de';
    if (lang.startsWith('es')) return 'es';
    if (lang.startsWith('pt')) return 'pt';
  }
  return 'en';
}

export function t(
  locale: ResolvedLocale,
  key: I18nKeys,
  params?: Record<string, string | number>
): string {
  let str = DICTS[locale]?.[key] ?? zhCN[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return str;
}

export function getRegionLabel(region: string, locale: ResolvedLocale): string {
  return REGION_LABELS[region]?.[locale] ?? REGION_LABELS[region]?.en ?? region;
}

export function getUserMetricLabel(metricKey: string, locale: ResolvedLocale): string {
  return USER_METRIC_I18N[metricKey]?.[locale] ?? USER_METRIC_I18N[metricKey]?.en ?? metricKey;
}

export function getStageMetricLabel(metricKey: string, locale: ResolvedLocale): string {
  return STAGE_METRIC_I18N[metricKey]?.[locale] ?? STAGE_METRIC_I18N[metricKey]?.en ?? metricKey;
}
