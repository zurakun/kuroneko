import type {
  ComicCard, HomeResult, ListResult, SearchResult, TypeResult, GenreResult, ComicDetail, ChapterResult, Genre
} from '@/types/komiku';
import type { Source } from './types';
import * as manhwadesu from '@/lib/manhwadesu-scraper';
import { getManhwadesuBaseUrl } from '@/lib/manhwadesu-base';
import { formatDateShort } from '@/lib/parse-date';

function slugFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return url
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/^\/+|\/+$/g, '');
}

/** "Oktober 26, 2026" → "October 26, 2026" biar bisa di-parse. */
const ID_MONTHS: Record<string, string> = {
  januari: 'January',
  februari: 'February',
  maret: 'March',
  april: 'April',
  mei: 'May',
  juni: 'June',
  juli: 'July',
  agustus: 'August',
  september: 'September',
  oktober: 'October',
  november: 'November',
  desember: 'December',
};

function normalizeDateText(value: string): string {
  return value.replace(/[A-Za-z]+/, (word) => ID_MONTHS[word.toLowerCase()] || word);
}

function formatChapterDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return formatDateShort(normalizeDateText(value));
}
function normalizeSlug(input: string): string {
  return decodeURIComponent(String(input || '').trim())
    .replace(/^manhwadesu:/i, '')
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/^\/+|\/+$/g, '');
}

function mapCard(item: any): ComicCard {
  return {
    title: item.title, slug: item.slug, url: item.url, thumbnail: item.thumbnail,
    genre: '', total_chapters: item.latest_chapter || '', meta: '', type: 'Manhwa',
  };
}

async function getHome(): Promise<HomeResult> {
  const [data, popularData] = await Promise.all([
    manhwadesu.getHome(1),
    manhwadesu.getPopular().catch(() => ({ items: [] })),
  ]);
  const items = data.items.map(mapCard);
  const popular = popularData.items.map(mapCard);
  return { total: items.length + popular.length, latest: items.slice(0, 20), popular: popular.slice(0, 20), items: [...items, ...popular] };
}

async function getLatest(page: number = 1): Promise<ListResult> {
  const data = await manhwadesu.getHome(page);
  return { page, total: data.total, items: data.items.map(mapCard) };
}

async function getPopular(options: { page?: number } = {}): Promise<ListResult> {
  const data = await manhwadesu.getPopular();
  return { page: 1, total: data.total, items: data.items.map(mapCard) };
}

async function search(keyword: string, options: { page?: number } = {}): Promise<SearchResult> {
  const clean = keyword.trim();
  if (!clean) throw new Error('Valid search keyword string is required');
  const page = Math.max(1, Number(options.page) || 1);
  const data = await manhwadesu.search(clean, page);
  const results = data.items.map(mapCard);
  return { keyword: clean, page, total: results.length, results };
}

async function getByType(type: string, options: { page?: number } = {}): Promise<TypeResult> {
  const page = Math.max(1, Number(options.page) || 1);
  const clean = String(type || '').toLowerCase();

  // Manhwadesu isinya manhwa; tipe lain sengaja kosong.
  if (clean && clean !== 'manhwa') {
    return { type: clean, page, total: 0, items: [] };
  }

  const data = await manhwadesu.getHome(page);
  const items = data.items.map(mapCard);
  return { type: clean || 'manhwa', page, total: data.total, items };
}

async function getByGenre(genre: string, options: { page?: number } = {}): Promise<GenreResult> {
  const page = Math.max(1, Number(options.page) || 1);
  const data = await manhwadesu.getByGenre(genre, page);
  const items = data.items.map(mapCard);
  return { genre, page, total: data.total, items };
}

// Cache singkat supaya navigasi balik ke detail tidak scrape ulang.
const RESPONSE_TTL_MS = 2 * 60 * 1000;
const detailCache = new Map<string, { at: number; data: ComicDetail }>();
const chapterCache = new Map<string, { at: number; data: ChapterResult }>();

function cacheGet<T>(cache: Map<string, { at: number; data: T }>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > RESPONSE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

function cacheSet<T>(cache: Map<string, { at: number; data: T }>, key: string, data: T, max = 100): void {
  cache.set(key, { at: Date.now(), data });
  if (cache.size > max) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

async function getDetail(slug: string): Promise<ComicDetail> {
  const cleanSlug = normalizeSlug(slug);
  const cached = cacheGet(detailCache, cleanSlug);
  if (cached) return cached;

  const data = await manhwadesu.getDetail(cleanSlug);
  const genres: Genre[] = (data.genres || []).map((g: any) => ({ name: g.name, slug: g.slug, url: g.url }));
  const chapters = data.chapters.map((c: any) => ({
    title: c.title,
    slug: c.slug,
    url: c.url,
    date: formatChapterDate(c.date),
  }));

  const result: ComicDetail = {
    title: data.title, slug: data.slug, url: data.url, thumbnail: data.thumbnail,
    type: data.info.type || 'Manhwa', status: data.info.status || 'Ongoing', genres,
    synopsis: data.synopsis,
    first_chapter: chapters.length ? chapters[chapters.length - 1] : null,
    latest_chapter: chapters.length ? chapters[0] : null,
    total_chapters: chapters.length, chapters,
  };

  cacheSet(detailCache, cleanSlug, result);
  return result;
}

async function getChapter(slug: string): Promise<ChapterResult> {
  const cleanSlug = normalizeSlug(slug);
  const cached = cacheGet(chapterCache, cleanSlug);
  if (cached) return cached;

  const data = await manhwadesu.getChapter(cleanSlug);

  const prevSlug = slugFromUrl(data.prev_url);
  const nextSlug = slugFromUrl(data.next_url);

  // Fallback kalau situs tidak menyertakan prev/next di data reader.
  // PENTING: pakai cleanSlug (tanpa prefix) supaya manga_url tidak dobel prefix.
  const match = cleanSlug.match(/(.+)-chapter-(\d+(?:\.\d+)?)/i);
  const base = match ? match[1] : cleanSlug.replace(/-chapter-.*$/i, '');
  const num = match ? parseFloat(match[2]) : NaN;

  const prev_chapter_url =
    prevSlug !== null
      ? `/baca/${prevSlug}`
      : !(data as any).at_first_chapter && Number.isFinite(num) && num > 1
        ? `/baca/${base}-chapter-${num - 1}`
        : null;

  const next_chapter_url =
    nextSlug !== null
      ? `/baca/${nextSlug}`
      : !(data as any).at_latest_chapter && Number.isFinite(num)
        ? `/baca/${base}-chapter-${num + 1}`
        : null;

  const result: ChapterResult = {
    title: data.title,
    slug: cleanSlug,
    url: data.url,
    manga_url: base ? `/komik/${base}` : null,
    prev_chapter_url,
    next_chapter_url,
    total_images: data.total_images,
    images: data.images,
  };

  cacheSet(chapterCache, cleanSlug, result);
  return result;
}

async function getRandom(options: { detail?: boolean } = {}) {
  const data = await manhwadesu.getRandom();
  if (options.detail !== false) return getDetail(data.slug);
  return mapCard(data);
}

export const manhwadesuSource: Source = {
  id: 'manhwadesu',
  name: 'Manhwadesu',
  baseUrl: getManhwadesuBaseUrl(),
  getHome, getLatest, getPopular, search, getByType, getByGenre, getDetail, getChapter, getRandom,
};
