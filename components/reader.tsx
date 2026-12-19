'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { ChapterLink, ChapterResult } from '@/types/komiku';
import type { SourceId } from '@/lib/sources/types';
import { slugWithSource } from '@/lib/sources/utils';
import {
  saveHistory,
  updateScrollPercent,
  getHistory,
} from '@/lib/history';
import {
  isBookmarked,
  subscribeBookmarks,
  toggleBookmark,
} from '@/lib/bookmarks';
import {
  AUTO_SPEED_MAX,
  AUTO_SPEED_MIN,
  AUTO_SPEED_STEP,
  resetReaderSettings,
  updateReaderSettings,
  useReaderSettings,
  type ReaderTheme,
  type ReaderWidth,
} from '@/lib/reader-settings';
import { useMotionEnabled, usePrefs, useSpring } from './prefs-provider';
import { BookmarkIcon, CloseIcon, SearchIcon } from './bottom-bar-icons';

const READER_WIDTH_MAX: Record<ReaderWidth, string> = {
  narrow: 'min(38rem, 100%)',
  medium: 'min(56rem, 100%)',
  wide: 'min(76rem, 100%)',
  full: '100%',
};

const WIDTH_OPTIONS: { value: ReaderWidth; label: string }[] = [
  { value: 'narrow', label: 'Sempit' },
  { value: 'medium', label: 'Sedang' },
  { value: 'wide', label: 'Lebar' },
  { value: 'full', label: 'Penuh' },
];

const THEME_OPTIONS: { value: ReaderTheme; label: string }[] = [
  { value: 'site', label: 'Situs' },
  { value: 'light', label: 'Terang' },
  { value: 'dark', label: 'Gelap' },
];

function getSpeedLabel(speed: number): string {
  if (speed <= 60) return 'Santai';
  if (speed <= 130) return 'Normal';
  if (speed <= 220) return 'Cepat';
  return 'Kilat';
}

type ReaderPanel = 'chapters' | 'settings' | null;

const MotionLink = motion.create(Link);

interface ReaderDetailInfo {
  title: string;
  cover: string;
  type: string;
  totalChapters: number;
  chapters: ChapterLink[];
  chapterUnit?: 'chapter' | 'episode';
}

function getChapterNumber(title: string): string {
  const match = title.match(
    /(?:chapter|episode|ch\.?)\s*([0-9]+(?:\.[0-9]+)?)/i
  );
  return match ? match[1] : '';
}

interface ReaderProps {
  chapter: ChapterResult;
  sourceId: SourceId;
}

function extractKomikSlug(mangaUrl: string | null): string | null {
  if (!mangaUrl) return null;
  return mangaUrl
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/^\/?komik\//, '')
    .replace(/^\//, '')
    .replace(/\/$/, '');
}

export function Reader({ chapter, sourceId }: ReaderProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const motionOn = useMotionEnabled();
  const chromeTransition = useSpring();
  const { prefs, setPref } = usePrefs();
  const readerSettings = useReaderSettings();
  const [progress, setProgress] = useState(0);
  const [showTopFab, setShowTopFab] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [panel, setPanel] = useState<ReaderPanel>(null);
  const [chapterQuery, setChapterQuery] = useState('');
  const [autoState, setAutoState] = useState<{
    slug: string;
    on: boolean;
  } | null>(null);
  const [detailState, setDetailState] = useState<{
    slug: string;
    info: ReaderDetailInfo;
  } | null>(null);

  const komikSlugRef = useRef<string | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const resumedRef = useRef(false);

  const rawKomikSlug = extractKomikSlug(chapter.manga_url);
  const detailInfo =
    detailState && detailState.slug === rawKomikSlug
      ? detailState.info
      : null;
  const savedBookmark = useSyncExternalStore(
    subscribeBookmarks,
    () => (rawKomikSlug ? isBookmarked(sourceId, rawKomikSlug) : false),
    () => false
  );

  const autoOn = autoState?.slug === chapter.slug && autoState.on;
  const panelOpen = panel !== null;
  const autoActive = autoOn && !panelOpen;

  const fallbackMangaTitle =
    chapter.title.replace(/\s*[-–]?\s*Chapter\s*\d+.*$/i, '').trim() ||
    chapter.title;
  const mangaTitle = detailInfo?.title || fallbackMangaTitle;

  // ============================================================
  // AUTO-SAVE RIWAYAT BACA
  // ============================================================
  useEffect(() => {
    const komikSlug = extractKomikSlug(chapter.manga_url);
    if (!komikSlug) return;
    komikSlugRef.current = komikSlug;

    const fallbackTitle =
      chapter.title.replace(/\s*[-–]?\s*Chapter\s*\d+.*$/i, '').trim() ||
      chapter.title;
    const fallbackInfo: ReaderDetailInfo = {
      title: fallbackTitle,
      cover: '',
      type: '',
      totalChapters: 0,
      chapters: [],
    };

    let cancelled = false;

    (async () => {
      try {
        // Build URL dengan prefix source
        const prefixedSlug =
          sourceId === 'komiku' ? komikSlug : `${sourceId}:${komikSlug}`;
        const res = await fetch(
          `/api/detail/${encodeURIComponent(prefixedSlug)}`
        );
        const data = await res.json();
        if (cancelled) return;

        const detail = data?.data;
        const info: ReaderDetailInfo = {
          title: detail?.title || fallbackTitle,
          cover: detail?.thumbnail || '',
          type: detail?.type || '',
          totalChapters: detail?.total_chapters || 0,
          chapters: Array.isArray(detail?.chapters) ? detail.chapters : [],
          chapterUnit: detail?.chapter_unit,
        };
        setDetailState({ slug: komikSlug, info });

        saveHistory(sourceId, {
          komikSlug,
          komikTitle: info.title,
          cover: info.cover,
          chapterSlug: chapter.slug,
          chapterTitle: chapter.title,
          totalChapters: info.totalChapters,
        });
      } catch {
        if (cancelled) return;
        setDetailState({ slug: komikSlug, info: fallbackInfo });
        saveHistory(sourceId, {
          komikSlug,
          komikTitle: fallbackTitle,
          cover: '',
          chapterSlug: chapter.slug,
          chapterTitle: chapter.title,
          totalChapters: 0,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chapter.slug, chapter.manga_url, chapter.title, sourceId]);

  // ============================================================
  // AUTO-RESUME SCROLL
  // ============================================================
  useEffect(() => {
    if (resumedRef.current) return;
    if (searchParams.get('resume') !== '1') return;
    if (!komikSlugRef.current) return;

    const komikSlug = komikSlugRef.current;
    resumedRef.current = true;

    const timer = setTimeout(() => {
      const items = getHistory(sourceId);
      const item = items.find((h) => h.komikSlug === komikSlug);
      if (!item || !item.scrollPercent || item.scrollPercent < 5) return;

      const docHeight = document.documentElement.scrollHeight;
      const target = (docHeight * item.scrollPercent) / 100;
      window.scrollTo({ top: target, behavior: 'auto' });
    }, 600);

    return () => clearTimeout(timer);
  }, [searchParams, sourceId]);

  // ============================================================
  // SCROLL PROGRESS + AUTO-SAVE POSISI
  // ============================================================
  useEffect(() => {
    let lastY = window.scrollY;
    let accumulated = 0;

    const onScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const p = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
      const percent = Math.min(100, Math.max(0, p));
      setProgress(percent);
      setShowTopFab(scrollTop > 400);

      const delta = scrollTop - lastY;
      lastY = scrollTop;
      accumulated += delta;
      // Di paling atas selalu tampil.
      if (scrollTop <= 72) {
        setChromeVisible(true);
        accumulated = 0;
      } else if (accumulated > 10) {
        // Scroll ke bawah = sembunyi.
        setChromeVisible(false);
        accumulated = 0;
      } else if (accumulated < -10) {
        // Scroll ke atas = muncul.
        setChromeVisible(true);
        accumulated = 0;
      }

      if (komikSlugRef.current) {
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = setTimeout(() => {
          if (komikSlugRef.current) {
            updateScrollPercent(
              sourceId,
              komikSlugRef.current,
              Math.round(percent)
            );
          }
        }, 1500);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [sourceId, chapter.slug]);

  // ============================================================
  // AUTO GULIR (AUTO BACA)
  // ============================================================
  useEffect(() => {
    if (!autoActive) return;
    let rafId = 0;
    let lastTime = performance.now();
    let position = window.scrollY;

    const step = (now: number) => {
      const dt = Math.min(now - lastTime, 120);
      lastTime = now;
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );

      if (position >= maxScroll - 0.5) {
        setAutoState({ slug: chapter.slug, on: false });
        setChromeVisible(true);
        return;
      }

      position = Math.min(
        maxScroll,
        position + (readerSettings.autoSpeed * dt) / 1000
      );
      window.scrollTo(0, position);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoActive, chapter.slug, readerSettings.autoSpeed]);

  // Scroll manual (wheel, sentuh layar, keyboard) menghentikan auto.
  useEffect(() => {
    if (!autoActive) return;
    const stop = () => setAutoState({ slug: chapter.slug, on: false });

    const onWheel = () => stop();
    const onTouchStart = (e: TouchEvent) => {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(
          '.reader-chrome-bottom, .reader-sheet, .reader-sheet-backdrop'
        )
      ) {
        return;
      }
      stop();
    };
    const onKey = (e: KeyboardEvent) => {
      if (
        [
          'ArrowUp',
          'ArrowDown',
          'PageUp',
          'PageDown',
          'Home',
          'End',
          ' ',
        ].includes(e.key)
      ) {
        stop();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('keydown', onKey);
    };
  }, [autoActive, chapter.slug]);

  const navigateChapter = (url: string) => {
    // URL dari source mungkin relative atau absolute
    const slug = url
      .replace(/^https?:\/\/[^/]+\//, '')
      .replace(/^\/?baca\//, '')
      .replace(/^\//, '')
      .replace(/\/$/, '');
    const prefixed = sourceId === 'komiku' ? slug : `${sourceId}:${slug}`;
    router.push(`/baca/${encodeURIComponent(prefixed)}`);
  };

  // Lock scroll halaman saat sheet (chapter/pengaturan) terbuka.
  useEffect(() => {
    if (!panelOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [panelOpen]);

  // ============================================================
  // KEYBOARD SHORTCUT
  // ============================================================
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (panelOpen) {
          setPanel(null);
          setChapterQuery('');
          return;
        }
        if (chapter.manga_url) {
          const slug = extractKomikSlug(chapter.manga_url);
          if (slug) {
            const prefixed =
              sourceId === 'komiku' ? slug : `${sourceId}:${slug}`;
            router.push(`/komik/${encodeURIComponent(prefixed)}`);
          }
        }
        return;
      }
      if (e.target instanceof HTMLInputElement) return;
      if (panelOpen) return;
      if (e.key === 'ArrowLeft' && chapter.prev_chapter_url) {
        navigateChapter(chapter.prev_chapter_url);
      } else if (e.key === 'ArrowRight' && chapter.next_chapter_url) {
        navigateChapter(chapter.next_chapter_url);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter, sourceId, panelOpen]);

  const getSlug = (url: string | null) => {
    if (!url) return null;
    const slug = url
      .replace(/^https?:\/\/[^/]+\//, '')
      .replace(/^\/?baca\//, '')
      .replace(/^\//, '')
      .replace(/\/$/, '');
    return sourceId === 'komiku' ? slug : `${sourceId}:${slug}`;
  };

  const prevSlug = getSlug(chapter.prev_chapter_url);
  const nextSlug = getSlug(chapter.next_chapter_url);
  const detailSlug = (() => {
    const slug = extractKomikSlug(chapter.manga_url);
    if (!slug) return null;
    return sourceId === 'komiku' ? slug : `${sourceId}:${slug}`;
  })();

  const handleBookmark = () => {
    if (!rawKomikSlug || !detailInfo) return;
    toggleBookmark(sourceId, {
      komikSlug: rawKomikSlug,
      title: mangaTitle,
      cover: detailInfo.cover,
      type: detailInfo.type,
      totalChapters: detailInfo.totalChapters,
    });
  };

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: motionOn ? 'smooth' : 'auto' });
  };

  const allChapters = detailInfo?.chapters ?? [];
  const normalizedQuery = chapterQuery.trim().toLowerCase();
  const filteredChapters = normalizedQuery
    ? allChapters.filter((ch) =>
        ch.title.toLowerCase().includes(normalizedQuery)
      )
    : allChapters;
  const chapterUnit = detailInfo?.chapterUnit === 'episode' ? 'episode' : 'chapter';

  const toggleAuto = () => {
    if (autoOn) {
      setAutoState({ slug: chapter.slug, on: false });
      return;
    }
    setChromeVisible(true);
    setAutoState({ slug: chapter.slug, on: true });
  };

  const openSheet = () => {
    setChapterQuery('');
    setPanel('chapters');
  };

  const openSettings = () => {
    setPanel('settings');
  };

  const closePanel = () => {
    setPanel(null);
    setChapterQuery('');
  };

  const speedPercent =
    ((readerSettings.autoSpeed - AUTO_SPEED_MIN) /
      (AUTO_SPEED_MAX - AUTO_SPEED_MIN)) *
    100;

  return (
    <div
      className="reader-root"
      data-reader-theme={readerSettings.theme}
    >
      <div className="reader-progress">
        <div
          className="reader-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      <AnimatePresence initial={false}>
        {chromeVisible && (
          <motion.header
            key="reader-top"
            className="reader-nav"
            initial={{ y: '-140%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '-140%', opacity: 0 }}
            transition={chromeTransition}
          >
            <div className="reader-nav-inner">
              {detailSlug ? (
                <Link
                  href={`/komik/${encodeURIComponent(detailSlug)}`}
                  className="reader-nav-btn"
                  aria-label="Kembali ke detail komik"
                  title="Kembali ke detail"
                >
                  <BackIcon />
                </Link>
              ) : (
                <span className="reader-nav-btn is-placeholder" aria-hidden="true" />
              )}

              <div className="reader-nav-center">
                <h1 className="reader-nav-title">{mangaTitle}</h1>
                <span className="reader-nav-chapter">{chapter.title}</span>
              </div>

              <div className="reader-nav-actions">
                {rawKomikSlug && (
                  <motion.button
                    type="button"
                    className={`reader-nav-btn reader-bookmark-btn ${
                      savedBookmark ? 'is-saved' : ''
                    }`}
                    onClick={handleBookmark}
                    disabled={!detailInfo}
                    whileTap={motionOn ? { scale: 0.88 } : undefined}
                    aria-pressed={savedBookmark}
                    aria-label={
                      savedBookmark
                        ? 'Hapus dari bookmark'
                        : 'Simpan ke bookmark'
                    }
                    title={savedBookmark ? 'Tersimpan' : 'Simpan'}
                  >
                    <BookmarkIcon size={19} />
                  </motion.button>
                )}

                {prevSlug ? (
                  <Link
                    href={`/baca/${encodeURIComponent(prevSlug)}`}
                    className="reader-nav-btn reader-nav-navbtn"
                    aria-label="Chapter sebelumnya"
                    title="Chapter sebelumnya (←)"
                  >
                    <ChevronLeft />
                  </Link>
                ) : (
                  <span
                    className="reader-nav-btn reader-nav-navbtn is-placeholder"
                    aria-hidden="true"
                  />
                )}
                {nextSlug ? (
                  <Link
                    href={`/baca/${encodeURIComponent(nextSlug)}`}
                    className="reader-nav-btn reader-nav-navbtn"
                    aria-label="Chapter selanjutnya"
                    title="Chapter selanjutnya (→)"
                  >
                    <ChevronRight />
                  </Link>
                ) : (
                  <span
                    className="reader-nav-btn reader-nav-navbtn is-placeholder"
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>
          </motion.header>
        )}
      </AnimatePresence>

      <div
        className="reader-content"
        style={{ maxWidth: READER_WIDTH_MAX[readerSettings.width] }}
      >
        {chapter.images.map((src, i) => (
          <img
            key={i}
            src={`/api/image-proxy?url=${encodeURIComponent(src)}`}
            alt={`Halaman ${i + 1}`}
            loading={i < 2 ? 'eager' : 'lazy'}
            decoding="async"
          />
        ))}
      </div>

      <div className="reader-bottom">
        <div className="reader-bottom-actions">
          {prevSlug ? (
            <Link
              href={`/baca/${encodeURIComponent(prevSlug)}`}
              className="btn btn-secondary"
            >
              ← Sebelumnya
            </Link>
          ) : (
            <button className="btn btn-secondary" disabled>
              ← Sebelumnya
            </button>
          )}

          {nextSlug ? (
            <Link
              href={`/baca/${encodeURIComponent(nextSlug)}`}
              className="btn btn-primary"
            >
              Selanjutnya →
            </Link>
          ) : (
            <button className="btn btn-primary" disabled>
              Selanjutnya →
            </button>
          )}
        </div>

        <button
          type="button"
          className="reader-bottom-link"
          onClick={openSheet}
        >
          Kembali ke daftar chapter
        </button>
      </div>

      <AnimatePresence initial={false}>
        {chromeVisible && (
          <motion.nav
            key="reader-bottom"
            className="reader-chrome-bottom"
            aria-label="Navigasi baca cepat"
            initial={{ y: '150%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '150%', opacity: 0 }}
            transition={chromeTransition}
          >
            <button
              type="button"
              className="reader-chrome-item"
              onClick={openSheet}
            >
              <ListIcon />
              <span>Chapter</span>
            </button>

            {prevSlug ? (
              <Link
                href={`/baca/${encodeURIComponent(prevSlug)}`}
                className="reader-chrome-item"
              >
                <ChevronLeft />
                <span>Sebelumnya</span>
              </Link>
            ) : (
              <button type="button" className="reader-chrome-item" disabled>
                <ChevronLeft />
                <span>Sebelumnya</span>
              </button>
            )}

            <button
              type="button"
              className={`reader-chrome-item reader-chrome-auto ${
                autoOn ? 'is-active' : ''
              }`}
              onClick={toggleAuto}
              aria-pressed={autoOn}
              title={autoOn ? 'Jeda auto gulir' : 'Mulai auto gulir'}
            >
              {autoOn ? <PauseIcon /> : <PlayIcon />}
              <span>Auto</span>
            </button>

            {nextSlug ? (
              <Link
                href={`/baca/${encodeURIComponent(nextSlug)}`}
                className="reader-chrome-item is-primary"
              >
                <ChevronRight />
                <span>Berikutnya</span>
              </Link>
            ) : (
              <button
                type="button"
                className="reader-chrome-item is-primary"
                disabled
              >
                <ChevronRight />
                <span>Berikutnya</span>
              </button>
            )}

            <button
              type="button"
              className={`reader-chrome-item ${
                panel === 'settings' ? 'is-active' : ''
              }`}
              onClick={openSettings}
              aria-label="Pengaturan reader"
              title="Pengaturan reader"
            >
              <SettingsIcon />
              <span>Atur</span>
            </button>
          </motion.nav>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {chromeVisible && !autoOn && (
          <motion.div
            key="reader-fab-stack"
            className="reader-fab-stack"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={chromeTransition}
          >
            <MotionLink
              href="/"
              className="reader-fab-home"
              aria-label="Kembali ke beranda"
              initial={
                motionOn ? { opacity: 0, scale: 0.6, rotate: -18 } : false
              }
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={chromeTransition}
              whileHover={motionOn ? { scale: 1.07, y: -2 } : undefined}
              whileTap={motionOn ? { scale: 0.88, rotate: -6 } : undefined}
            >
              <HomeFabIcon />
            </MotionLink>

            <AnimatePresence>
              {showTopFab && (
                <motion.button
                  key="reader-fab-top"
                  type="button"
                  className="reader-fab-top"
                  onClick={handleScrollTop}
                  aria-label="Kembali ke atas"
                  title="Kembali ke atas"
                  initial={{ opacity: 0, y: 10, scale: 0.6 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.6 }}
                  transition={chromeTransition}
                  whileTap={motionOn ? { scale: 0.9 } : undefined}
                >
                  <ArrowUpIcon />
                </motion.button>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {panel === 'chapters' && (
          <>
            <motion.div
              key="reader-sheet-backdrop"
              className="reader-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={motionOn ? { duration: 0.22 } : { duration: 0 }}
              onClick={closePanel}
            />

            <motion.div
              key="reader-sheet"
              className="reader-sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reader-sheet-title"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={chromeTransition}
            >
              <div className="reader-sheet-top">
                <div className="reader-sheet-heading">
                  <h2 id="reader-sheet-title" className="reader-sheet-title">
                    Daftar Chapter
                  </h2>
                  <span className="reader-sheet-count">
                    {allChapters.length > 0
                      ? `${allChapters.length} ${chapterUnit}`
                      : detailInfo
                        ? `0 ${chapterUnit}`
                        : 'Memuat...'}
                  </span>
                </div>
                <button
                  type="button"
                  className="reader-sheet-close"
                  onClick={closePanel}
                  aria-label="Tutup daftar chapter"
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              {!detailInfo ? (
                <div className="reader-sheet-state">
                  <span className="reader-loading-spinner" aria-hidden="true" />
                  <span>Memuat daftar chapter...</span>
                </div>
              ) : allChapters.length === 0 ? (
                <div className="reader-sheet-state">
                  <span>Daftar chapter belum tersedia.</span>
                </div>
              ) : (
                <>
                  <div className="reader-sheet-search">
                    <span className="reader-sheet-search-icon" aria-hidden="true">
                      <SearchIcon size={18} />
                    </span>
                    <input
                      type="text"
                      value={chapterQuery}
                      onChange={(e) => setChapterQuery(e.target.value)}
                      placeholder="Cari chapter..."
                      aria-label="Cari chapter"
                      inputMode="search"
                      autoComplete="off"
                    />
                    {chapterQuery && (
                      <button
                        type="button"
                        className="reader-sheet-clear"
                        onClick={() => setChapterQuery('')}
                        aria-label="Hapus pencarian"
                      >
                        <CloseIcon size={15} />
                      </button>
                    )}
                  </div>

                  <ul className="reader-sheet-list">
                    {filteredChapters.map((ch) => {
                      const isCurrent = ch.slug === chapter.slug;
                      const numberLabel = getChapterNumber(ch.title);
                      const href = `/baca/${encodeURIComponent(
                        slugWithSource(sourceId, ch.slug)
                      )}`;
                      return (
                        <li key={ch.slug}>
                          <Link
                            href={href}
                            className={`reader-sheet-item ${
                              isCurrent ? 'is-current' : ''
                            }`}
                            aria-current={isCurrent ? 'page' : undefined}
                            onClick={closePanel}
                          >
                            <span className="reader-sheet-num">
                              {numberLabel || '•'}
                            </span>
                            <span className="reader-sheet-text">
                              <span className="reader-sheet-name">
                                {ch.title}
                              </span>
                              {ch.date && (
                                <span className="reader-sheet-date">
                                  {ch.date}
                                </span>
                              )}
                            </span>
                            {isCurrent && (
                              <span className="reader-sheet-badge">Dibaca</span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>

                  {filteredChapters.length === 0 && (
                    <div className="reader-sheet-state">
                      <span>Chapter tidak ditemukan.</span>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {panel === 'settings' && (
          <>
            <motion.div
              key="reader-settings-backdrop"
              className="reader-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={motionOn ? { duration: 0.22 } : { duration: 0 }}
              onClick={closePanel}
            />

            <motion.div
              key="reader-settings"
              className="reader-sheet reader-settings"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reader-settings-title"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={chromeTransition}
            >
              <div className="reader-sheet-top">
                <div className="reader-sheet-heading">
                  <h2 id="reader-settings-title" className="reader-sheet-title">
                    Pengaturan Reader
                  </h2>
                </div>
                <button
                  type="button"
                  className="reader-sheet-close"
                  onClick={closePanel}
                  aria-label="Tutup pengaturan"
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              <div className="reader-settings-body">
                <section className="reader-settings-group">
                  <h3 className="reader-settings-heading">Auto</h3>
                  <div className="reader-settings-card">
                    <div className="reader-settings-field">
                      <div className="reader-settings-row reader-settings-row-between">
                        <span className="reader-settings-label">
                          Kecepatan gulir
                        </span>
                        <span className="reader-settings-value">
                          {getSpeedLabel(readerSettings.autoSpeed)} ·{' '}
                          {readerSettings.autoSpeed} px/dtk
                        </span>
                      </div>
                      <input
                        type="range"
                        className="reader-range"
                        min={AUTO_SPEED_MIN}
                        max={AUTO_SPEED_MAX}
                        step={AUTO_SPEED_STEP}
                        value={readerSettings.autoSpeed}
                        onChange={(e) =>
                          updateReaderSettings({
                            autoSpeed: Number(e.target.value),
                          })
                        }
                        aria-label="Kecepatan auto gulir"
                        style={
                          { '--range-fill': `${speedPercent}%` } as CSSProperties
                        }
                      />
                      <div
                        className="reader-range-labels"
                        aria-hidden="true"
                      >
                        <span>Lambat</span>
                        <span>Cepat</span>
                      </div>
                    </div>

                    <div className="reader-settings-row reader-settings-row-between reader-settings-toggle-row">
                      <div className="reader-settings-text">
                        <span className="reader-settings-label">Auto gulir</span>
                        <span className="reader-settings-hint">
                          Gulir halaman otomatis. Sentuh layar atau scroll
                          manual untuk berhenti.
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoOn}
                        aria-label="Aktifkan auto gulir"
                        className={`reader-switch ${autoOn ? 'is-on' : ''}`}
                        onClick={toggleAuto}
                      >
                        <span className="reader-switch-knob" />
                      </button>
                    </div>
                  </div>
                </section>

                <section className="reader-settings-group">
                  <h3 className="reader-settings-heading">Tampilan</h3>
                  <div className="reader-settings-card">
                    <div className="reader-settings-field">
                      <span className="reader-settings-label">
                        Lebar halaman
                      </span>
                      <div className="reader-segmented reader-segmented-4">
                        {WIDTH_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            className={`reader-segment ${
                              readerSettings.width === opt.value
                                ? 'is-active'
                                : ''
                            }`}
                            aria-pressed={readerSettings.width === opt.value}
                            onClick={() =>
                              updateReaderSettings({ width: opt.value })
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="reader-settings-field">
                      <span className="reader-settings-label">Tema baca</span>
                      <div className="reader-segmented reader-segmented-3">
                        {THEME_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            className={`reader-segment ${
                              readerSettings.theme === opt.value
                                ? 'is-active'
                                : ''
                            }`}
                            aria-pressed={readerSettings.theme === opt.value}
                            onClick={() =>
                              updateReaderSettings({ theme: opt.value })
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="reader-settings-group">
                  <h3 className="reader-settings-heading">Umum</h3>
                  <div className="reader-settings-card">
                    <div className="reader-settings-row reader-settings-row-between">
                      <div className="reader-settings-text">
                        <span className="reader-settings-label">Animasi</span>
                        <span className="reader-settings-hint">
                          Transisi dan efek gerak di seluruh situs.
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={prefs.animations}
                        aria-label="Aktifkan animasi"
                        className={`reader-switch ${
                          prefs.animations ? 'is-on' : ''
                        }`}
                        onClick={() =>
                          setPref('animations', !prefs.animations)
                        }
                      >
                        <span className="reader-switch-knob" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="reader-settings-reset"
                    onClick={() => resetReaderSettings()}
                  >
                    Reset pengaturan reader
                  </button>
                </section>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function BackIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

function ChevronLeft() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function ChevronRight() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 6h13M8 12h13M8 18h13" />
      <path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" strokeWidth="2.4" />
    </svg>
  );
}

function ArrowUpIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

function HomeFabIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path className="reader-home-roof" d="M3 10.8 12 3.2l9 7.6" />
      <path
        className="reader-home-body"
        d="M5.4 9.2V20a1 1 0 0 0 1 1h11.2a1 1 0 0 0 1-1V9.2"
      />
      <path
        className="reader-home-door"
        d="M9.7 21v-5.2a1 1 0 0 1 1-1h2.6a1 1 0 0 1 1 1V21"
      />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7.5 4.8a1 1 0 0 0-1.5.86v12.68a1 1 0 0 0 1.5.86l10.5-6.34a1 1 0 0 0 0-1.72L7.5 4.8z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4" height="14" rx="1.2" />
      <rect x="14" y="5" width="4" height="14" rx="1.2" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}
