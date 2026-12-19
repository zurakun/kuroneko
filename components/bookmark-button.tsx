'use client';

import { useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { SourceId } from '@/lib/sources/types';
import {
  isBookmarked,
  subscribeBookmarks,
  toggleBookmark,
} from '@/lib/bookmarks';
import { useMotionEnabled } from './prefs-provider';
import { BookmarkIcon } from './bottom-bar-icons';

interface BookmarkButtonProps {
  sourceId: SourceId;
  komikSlug: string;
  title: string;
  cover: string;
  type: string;
  totalChapters: number;
}

export function BookmarkButton({
  sourceId,
  komikSlug,
  title,
  cover,
  type,
  totalChapters,
}: BookmarkButtonProps) {
  const motionOn = useMotionEnabled();

  // Server & hidrasi pertama = false, lalu otomatis sinkron ke localStorage.
  const saved = useSyncExternalStore(
    subscribeBookmarks,
    () => isBookmarked(sourceId, komikSlug),
    () => false
  );

  const label = saved ? 'Tersimpan' : 'Simpan';

  return (
    <motion.button
      type="button"
      className={`btn btn-secondary bookmark-btn ${saved ? 'is-saved' : ''}`}
      aria-pressed={saved}
      aria-label={saved ? 'Hapus dari bookmark' : 'Simpan ke bookmark'}
      whileTap={motionOn ? { scale: 0.96 } : undefined}
      onClick={() =>
        toggleBookmark(sourceId, {
          komikSlug,
          title,
          cover,
          type,
          totalChapters,
        })
      }
    >
      <motion.span
        className="bookmark-btn-icon"
        key={saved ? 'on' : 'off'}
        initial={motionOn && saved ? { scale: 0.6, rotate: -12 } : false}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 14 }}
      >
        <BookmarkIcon size={18} />
      </motion.span>

      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={label}
          initial={motionOn ? { opacity: 0, y: 6 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionOn ? { opacity: 0, y: -6 } : { opacity: 0 }}
          transition={{ duration: motionOn ? 0.14 : 0 }}
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}