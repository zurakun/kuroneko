'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { SourceId } from '@/lib/sources/types';
import { slugWithSource } from '@/lib/sources/utils';
import {
  clearBookmarks,
  getBookmarks,
  removeBookmark,
  subscribeBookmarks,
  type BookmarkItem,
} from '@/lib/bookmarks';
import { ComicCover } from './comic-cover';
import { CloseIcon } from './bottom-bar-icons';
import { useMotionEnabled, useSpring } from './prefs-provider';

type SortMode = 'recent' | 'title';

const SORTS: { id: SortMode; label: string }[] = [
  { id: 'recent', label: 'Terbaru disimpan' },
  { id: 'title', label: 'A - Z' },
];

export function BookmarkList({ sourceId }: { sourceId: SourceId }) {
  const motionOn = useMotionEnabled();
  const spring = useSpring();
  const [items, setItems] = useState<BookmarkItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const [sort, setSort] = useState<SortMode>('recent');

  useEffect(() => {
    const load = () => setItems(getBookmarks(sourceId));
    setMounted(true);
    load();
    return subscribeBookmarks(load);
  }, [sourceId]);

  const sorted = useMemo(() => {
    if (sort === 'title') {
      return [...items].sort((a, b) =>
        a.title.localeCompare(b.title, 'id', { sensitivity: 'base' })
      );
    }
    return items; // sudah urut terbaru
  }, [items, sort]);

  if (!mounted) return null;

  if (items.length === 0) {
    return (
      <div className="empty-state">
        Belum ada bookmark di server ini. Buka halaman komik lalu tekan
        Simpan.
      </div>
    );
  }

  const handleClear = () => {
    if (!confirm('Hapus semua bookmark di server ini?')) return;
    clearBookmarks(sourceId);
  };

  return (
    <>
      <div className="bookmark-toolbar">
        <span className="history-count">{items.length} komik</span>

        <div className="bookmark-sort" role="radiogroup" aria-label="Urutkan">
          {SORTS.map((s) => {
            const active = sort === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`bookmark-sort-btn ${active ? 'is-active' : ''}`}
                onClick={() => setSort(s.id)}
              >
                {active && (
                  <motion.span
                    layoutId="bookmark-sort-pill"
                    className="bookmark-sort-pill"
                    transition={spring}
                  />
                )}
                <span className="bookmark-sort-label">{s.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="history-clear-btn"
          onClick={handleClear}
        >
          Hapus semua
        </button>
      </div>

      <ul className="comic-grid bookmark-grid">
        <AnimatePresence initial={false}>
          {sorted.map((item) => {
            const href = `/komik/${encodeURIComponent(
              slugWithSource(sourceId, item.komikSlug)
            )}`;
            return (
              <motion.li
                key={item.komikSlug}
                className="bookmark-item"
                layout={motionOn}
                initial={motionOn ? { opacity: 0, scale: 0.92 } : false}
                animate={{ opacity: 1, scale: 1 }}
                exit={
                  motionOn
                    ? { opacity: 0, scale: 0.85 }
                    : { opacity: 0, transition: { duration: 0 } }
                }
                transition={spring}
              >
                <Link href={href} className="comic-card">
                  <div className="comic-card-cover">
                    <ComicCover
                      src={
                        item.cover
                          ? `/api/image-proxy?url=${encodeURIComponent(item.cover)}`
                          : ''
                      }
                      alt={item.title}
                    />
                    {item.type && (
                      <span className="comic-card-badge">{item.type}</span>
                    )}
                  </div>
                  <h3 className="comic-card-title">{item.title}</h3>
                  {item.totalChapters > 0 && (
                    <p className="comic-card-meta">
                      {item.totalChapters} chapter
                    </p>
                  )}
                </Link>

                <button
                  type="button"
                  className="bookmark-remove"
                  onClick={() => removeBookmark(sourceId, item.komikSlug)}
                  aria-label={`Hapus ${item.title} dari bookmark`}
                  title="Hapus dari bookmark"
                >
                  <CloseIcon size={14} />
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </>
  );
}