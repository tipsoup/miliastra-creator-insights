import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 26, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 28 28"
    fill="none"
    aria-hidden="true"
    className={className}
    style={{ flexShrink: 0 }}
  >
    <defs>
      <linearGradient id="mci-brand-bg" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#313987" />
        <stop offset="55%" stopColor="#4f46e5" />
        <stop offset="100%" stopColor="#6366f1" />
      </linearGradient>
      <linearGradient id="mci-brand-ring" x1="4" y1="18" x2="24" y2="10" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#c7d2fe" stopOpacity="0.25" />
        <stop offset="50%" stopColor="#e0e7ff" stopOpacity="0.92" />
        <stop offset="100%" stopColor="#fef3c7" stopOpacity="0.55" />
      </linearGradient>
      <linearGradient id="mci-brand-star" x1="8" y1="6" x2="20" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="100%" stopColor="#e0e7ff" />
      </linearGradient>
    </defs>
    <rect width="28" height="28" rx="7" fill="url(#mci-brand-bg)" />
    <ellipse
      cx="14"
      cy="14.2"
      rx="10.2"
      ry="4.2"
      transform="rotate(-24 14 14.2)"
      stroke="url(#mci-brand-ring)"
      strokeWidth="1.55"
      strokeLinecap="round"
    />
    <path
      d="M14 5.2C14.85 10.2 17.8 13.15 22.8 14C17.8 14.85 14.85 17.8 14 22.8C13.15 17.8 10.2 14.85 5.2 14C10.2 13.15 13.15 10.2 14 5.2Z"
      fill="url(#mci-brand-star)"
    />
    <circle cx="21.2" cy="7.2" r="1.15" fill="#fef3c7" />
  </svg>
);
