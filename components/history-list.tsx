'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { SourceId } from '@/lib/sources/types';
import {
  getHistory,
  deleteHistory,
  clearHistory,
  formatRelativeTime,
  type HistoryItem,
} from '@/lib/history';

interface HistoryListProps {
  sourceId: SourceId;
  limit?: number;
  showClearButton?: boolean;
  featured?: boolean;
}

export function HistoryList({
  sourceId,
  limit,
  showClearButton = false,
  featured = false,
}: HistoryListProps) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [mounted, setMounted] = useState(false);

  const load = () => {
    const all = getHistory(sourceId);
    setItems(limit ? all.slice(0, limit) : all);
  };

  useEffect(() => {
    setMounted(true);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit, sourceId]);

  const handleDelete = (komikSlug: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    deleteHistory(sourceId, komikSlug);
    load();
  };

  const handleClear = () => {
    if (!confirm('Hapus semua riwayat baca?')) return;
    clearHistory(sourceId);
    load();
  };

  if (!mounted) return null;

  if (items.length === 0) {
    return (
      <div className="empty-state">
        Belum ada riwayat baca di server ini. Buka chapter buat mulai.
      </div>
    );
  }

  return (
    <>
      {showClearButton && (
        <div className="history-header">
          <span className="history-count">{items.length} komik</span>
          <button
            type="button"
            className="history-clear-btn"
            onClick={handleClear}
          >
            Hapus semua
          </button>
        </div>
      )}

      <ul className={`history-list ${featured ? 'history-list-featured' : ''}`}>
        {items.map((item) => {
          const hasProgress =
            item.scrollPercent > 5 && item.scrollPercent < 95;

          const prefixedChapter =
            sourceId === 'komiku'
              ? item.chapterSlug
              : `${sourceId}:${item.chapterSlug}`;

          return (
            <li key={item.komikSlug}>
              <Link
                href={`/baca/${encodeURIComponent(prefixedChapter)}?resume=1`}
                className="history-item"
              >
                <div className="history-cover">
                  {item.cover ? (
                    <img
                      src={`/api/image-proxy?url=${encodeURIComponent(item.cover)}`}
                      alt={item.komikTitle}
                      loading="lazy"
                    />
                  ) : (
                    <div
                      className="history-cover-placeholder"
                      aria-hidden="true"
                    />
                  )}
                  {hasProgress && (
                    <div
                      className="history-cover-progress"
                      style={{ width: `${item.scrollPercent}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="history-info">
                  <h3 className="history-title">{item.komikTitle}</h3>
                  <p className="history-chapter">
                    {item.chapterTitle}
                    {item.totalChapters > 0 && (
                      <span className="history-progress">
                        {' '}
                        · {item.totalChapters} chapter
                      </span>
                    )}
                  </p>
                  <p className="history-time">
                    {formatRelativeTime(item.timestamp)}
                    {hasProgress && (
                      <span className="history-percent">
                        {' '}
                        · {item.scrollPercent}%
                      </span>
                    )}
                  </p>
                  {featured && (
                    <span className="history-cta">
                      <span>Lanjut baca</span>
                      <ArrowRightIcon />
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="history-delete-btn"
                  onClick={(e) => handleDelete(item.komikSlug, e)}
                  aria-label={`Hapus ${item.komikTitle} dari riwayat`}
                  title="Hapus dari riwayat"
                >
                  <CloseIcon />
                </button>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
