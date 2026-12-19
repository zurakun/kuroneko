// CLIENT-ONLY: bookmark disimpan di localStorage, dipisah per server
// (pola yang sama dengan lib/history.ts).
import type { SourceId } from '@/lib/sources/types';

const MAX_ITEMS = 300;
export const BOOKMARK_EVENT = 'kuroneko:bookmarks';

function storageKey(sourceId: SourceId): string {
  return `kuroneko:bookmarks:${sourceId}`;
}

export interface BookmarkItem {
  /** Slug komik TANPA prefix server (sama seperti detail.slug). */
  komikSlug: string;
  title: string;
  /** URL cover asli (di-proxy saat ditampilkan). */
  cover: string;
  type: string;
  totalChapters: number;
  addedAt: number;
}

// ============================================================
// READ
// ============================================================
export function getBookmarks(sourceId: SourceId): BookmarkItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey(sourceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (item): item is BookmarkItem =>
          item &&
          typeof item === 'object' &&
          typeof item.komikSlug === 'string' &&
          typeof item.title === 'string' &&
          typeof item.addedAt === 'number'
      )
      .map((item) => ({
        ...item,
        cover: typeof item.cover === 'string' ? item.cover : '',
        type: typeof item.type === 'string' ? item.type : '',
        totalChapters:
          typeof item.totalChapters === 'number' ? item.totalChapters : 0,
      }))
      .sort((a, b) => b.addedAt - a.addedAt);
  } catch {
    return [];
  }
}

export function isBookmarked(sourceId: SourceId, komikSlug: string): boolean {
  return getBookmarks(sourceId).some((b) => b.komikSlug === komikSlug);
}

// ============================================================
// WRITE
// ============================================================
function write(sourceId: SourceId, items: BookmarkItem[]): void {
  try {
    window.localStorage.setItem(storageKey(sourceId), JSON.stringify(items));
    // Kabari komponen lain di tab yang sama (event "storage" cuma untuk tab lain).
    window.dispatchEvent(new Event(BOOKMARK_EVENT));
  } catch {}
}

export function addBookmark(
  sourceId: SourceId,
  item: Omit<BookmarkItem, 'addedAt'>
): void {
  if (typeof window === 'undefined') return;
  const rest = getBookmarks(sourceId).filter(
    (b) => b.komikSlug !== item.komikSlug
  );
  write(sourceId, [{ ...item, addedAt: Date.now() }, ...rest].slice(0, MAX_ITEMS));
}

export function removeBookmark(sourceId: SourceId, komikSlug: string): void {
  if (typeof window === 'undefined') return;
  write(
    sourceId,
    getBookmarks(sourceId).filter((b) => b.komikSlug !== komikSlug)
  );
}

/** Mengembalikan status terbaru (true = sekarang tersimpan). */
export function toggleBookmark(
  sourceId: SourceId,
  item: Omit<BookmarkItem, 'addedAt'>
): boolean {
  if (isBookmarked(sourceId, item.komikSlug)) {
    removeBookmark(sourceId, item.komikSlug);
    return false;
  }
  addBookmark(sourceId, item);
  return true;
}

export function clearBookmarks(sourceId: SourceId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey(sourceId));
    window.dispatchEvent(new Event(BOOKMARK_EVENT));
  } catch {}
}

// ============================================================
// SUBSCRIBE (tab yang sama + tab lain)
// ============================================================
export function subscribeBookmarks(callback: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith('kuroneko:bookmarks:')) callback();
  };
  window.addEventListener(BOOKMARK_EVENT, callback);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(BOOKMARK_EVENT, callback);
    window.removeEventListener('storage', onStorage);
  };
}