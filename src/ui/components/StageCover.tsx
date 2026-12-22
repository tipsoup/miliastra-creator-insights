import React, { useEffect, useState } from 'react';
import { sanitizeAssetUrl } from '../../core/assetUrl';

interface StageCoverProps {
  coverUrl?: string;
  stageName: string;
  width?: number;
  height?: number;
}

export const StageCover: React.FC<StageCoverProps> = ({
  coverUrl,
  stageName,
  width = 72,
  height = 40,
}) => {
  const safeCoverUrl = sanitizeAssetUrl(coverUrl);
  const [errored, setErrored] = useState(false);
  useEffect(() => {
    setErrored(false);
  }, [safeCoverUrl]);
  const initial = (stageName || '?').trim().slice(0, 1).toUpperCase();

  if (!safeCoverUrl || errored) {
    return (
      <div
        style={{
          width,
          height,
          borderRadius: 5,
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          color: 'var(--text-secondary)',
          display: 'grid',
          placeItems: 'center',
          fontSize: Math.max(12, Math.round(height * 0.4)),
          fontWeight: 700,
          flexShrink: 0,
        }}
        title={stageName}
      >
        {initial}
      </div>
    );
  }

  return (
    <img
      src={safeCoverUrl}
      alt={stageName}
      loading="lazy"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      style={{
        width,
        height,
        objectFit: 'cover',
        borderRadius: 5,
        border: '1px solid var(--border-subtle)',
        background: 'var(--bg-subtle)',
        flexShrink: 0,
        display: 'block',
      }}
    />
  );
};
