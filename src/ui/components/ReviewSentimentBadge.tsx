import React from 'react';
import { t, type ResolvedLocale } from '../../i18n';

interface ReviewSentimentBadgeProps {
  isRecommend: boolean;
  locale: ResolvedLocale;
}

export const ReviewSentimentBadge: React.FC<ReviewSentimentBadgeProps> = ({
  isRecommend,
  locale,
}) => {
  return (
    <span
      className="mci-pill-badge"
      style={{
        background: isRecommend ? 'var(--review-good-soft)' : 'var(--review-bad-soft)',
        color: isRecommend ? 'var(--review-good)' : 'var(--review-bad)',
      }}
    >
      {isRecommend ? (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="7" r="5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
          <path d="M8 4.4L8.8 6.1L10.6 6.4L9.3 7.6L9.6 9.4L8 8.5L6.4 9.4L6.7 7.6L5.4 6.4L7.2 6.1L8 4.4Z" fill="currentColor" />
          <path d="M5.5 11.2V14.5L8 13.2L10.5 14.5V11.2" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 2.2L14 12.8H2L8 2.2Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M8 6.2V9.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="0.85" fill="currentColor" />
        </svg>
      )}
      {isRecommend ? t(locale, 'recommendLabel') : t(locale, 'notRecommendLabel')}
    </span>
  );
};
