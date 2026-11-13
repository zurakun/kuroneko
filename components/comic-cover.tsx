'use client';

import { useState } from 'react';

interface ComicCoverProps {
  src: string;
  alt: string;
  priority?: boolean;
}

// Gambar cover dengan fallback: kalau gambar gagal dimuat (404/403 dari
// sumber), tampilkan placeholder rapi alih-alih ikon gambar rusak.
export function ComicCover({ src, alt, priority = false }: ComicCoverProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <div className="comic-card-cover-fallback" aria-hidden="true" />;
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
