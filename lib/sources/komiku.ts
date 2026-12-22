import * as cheerio from 'cheerio';
import { upstreamFetch, fetchViaReader } from '@/lib/upstream-fetch';
import type {
  ComicCard,
  HomeResult,
  ListResult,
  SearchResult,
  TypeResult,
  GenreResult,
  ComicDetail,
  ChapterResult,
} from '@/types/komiku';
import type { Source } from './types';
import { parseDate } from '@/lib/parse-date';
import { fetchLog, fetchWarn } from '@/lib/log';

const BASE_URL = 'https://komiku.online';

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache',
  Pragma: 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
  'sec-ch-ua':
    '"Chromium";v="131", "Not_A Brand";v="24", "Google Chrome";v="131"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  Referer: 'https://komiku.online/',
};

export const GENRES = [
  'aksi', 'komedi', 'romantis', 'drama', 'shounen', 'petualangan',
  'school-life', 'slice-of-life', 'seinen', 'supernatural', 'bela-diri',
  'ecchi', 'harem', 'shoujo', 'misteri', 'sejarah', 'ngewe', 'sihir',
  'fiksi-ilmiah', 'psikologis', 'horor', 'reinkarnasi', 'dewasa', 'tragedi',
];

// ============================================================
// FETCH HELPER
// ============================================================
async function fetchHtml(
  url: string,
  options: { retries?: number; timeoutMs?: number; reader?: boolean } = {}
): Promise<string> {
  const retries = options.retries ?? 1;
  const useReader = options.reader ?? true;
  const timeoutMs = options.timeoutMs ?? 9000;

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      fetchLog(
        `[komiku] ${attempt > 0 ? `retry #${attempt} ` : ''}GET ${url}`
      );

      const res = await upstreamFetch(url, {
        headers: DEFAULT_HEADERS,
        signal: controller.signal,
        redirect: 'follow',
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }

      return await res.text();
    } catch (err) {
      lastError = err;
      const cause =
        err instanceof Error && (err as any).cause
          ? ` (cause: ${String((err as any).cause)})`
          : '';
      fetchWarn(
        `[komiku] attempt ${attempt + 1}/${retries + 1} failed${cause}`,
        err instanceof Error ? err.message : err
      );

      // 404 memang tidak ada: langsung lempar.
      if (err instanceof Error && /HTTP 404/.test(err.message)) {
        throw err;
      }
      // 4xx lain (403/429) percuma diulang: langsung ke jalur cadangan.
      if (err instanceof Error && /HTTP 4\d\d/.test(err.message)) {
        break;
      }

      if (attempt < retries) {
        const delay = 800 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delay));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  // Jalur cadangan (reader), cukup SEKALI setelah akses langsung gagal,
  // termasuk saat timeout / diblokir DNS, bukan hanya saat HTTP error.
  if (useReader) {
    const proxied = await fetchViaReader(url);
    if (proxied) return proxied;
  }

  const causeMsg =
    lastError instanceof Error
      ? `${lastError.message}${
          (lastError as any).cause
            ? ` — cause: ${String((lastError as any).cause)}`
            : ''
        }`
      : String(lastError);

  console.error(`[komiku] fetch gagal: ${url} — ${causeMsg}`);
  throw new Error(`fetch failed: ${url} — ${causeMsg}`);
}

// ============================================================
// PETA TANGGAL UPDATE — dari sitemap Komiku
// ------------------------------------------------------------
// Kartu di halaman listing Komiku TIDAK memuat tanggal. Sitemap
// menyediakan <loc> + <lastmod> per judul (±7.300 entri) dan nilainya
// sama dengan tanggal chapter terbaru. Jadi cukup 2 request, di-cache,
// lalu dipakai untuk mengisi `latest_chapter_time` di semua kartu —
// supaya tampilannya konsisten dengan sumber Shinigami.
// ============================================================
const UPDATE_SITEMAPS = [
  `${BASE_URL}/sitemap-komik-1.xml`,
  `${BASE_URL}/sitemap-komik-2.xml`,
];

const UPDATE_MAP_TTL_MS = 30 * 60 * 1000; // 30 menit
const UPDATE_MAP_TIMEOUT_MS = 12_000;

// Path yang bukan halaman komik (jaga-jaga kalau ikut masuk sitemap).
const RESERVED_SLUGS = new Set([
  'manga', 'manhwa', 'manhua', 'baca', 'genre', 'page', 'abjad',
  'populer', 'terbaru', 'daftar-komik', 'dmca', 'privacy-policy',
  'terms', 'contact',
]);

let updateMapCache: { fetchedAt: number; map: Map<string, number> } | null =
  null;
let updateMapInFlight: Promise<Map<string, number>> | null = null;

/** "https://komiku.online/the-shamans-blade/" → "the-shamans-blade" */
function slugFromUrl(url: string): string {
  return url
    .replace(/^https?:\/\/[^/]+\//, '')
    .replace(/[?#].*$/, '')
    .replace(/^\/+|\/+$/g, '');
}

function parseSitemapEntries(xml: string): Array<[string, number]> {
  const entries: Array<[string, number]> = [];
  const entryRe =
    /<loc>\s*([^<\s]+)\s*<\/loc>\s*<lastmod>\s*([^<\s]+)\s*<\/lastmod>/g;

  let match: RegExpExecArray | null;
  while ((match = entryRe.exec(xml)) !== null) {
    const slug = slugFromUrl(match[1]);
    if (!slug || slug.includes('.') || RESERVED_SLUGS.has(slug)) continue;

    const ts = parseDate(match[2]);
    if (ts !== undefined) entries.push([slug, ts]);
  }

  return entries;
}

async function buildUpdateMap(): Promise<Map<string, number>> {
  const xmlDocs = await Promise.all(
    UPDATE_SITEMAPS.map((url) =>
      fetchHtml(url, {
        retries: 1,
        timeoutMs: UPDATE_MAP_TIMEOUT_MS,
        reader: false, // cuma data pelengkap, jangan buang waktu
      }).catch(
        (err) => {
          fetchWarn(
            '[komiku] sitemap gagal dimuat:',
            url,
            err instanceof Error ? err.message : err
          );
          return '';
        }
      )
    )
  );

  const map = new Map<string, number>();
  for (const xml of xmlDocs) {
    if (!xml) continue;
    for (const [slug, ts] of parseSitemapEntries(xml)) {
      const prev = map.get(slug);
      if (prev === undefined || ts > prev) map.set(slug, ts);
    }
  }

  return map;
}

/** Peta slug → timestamp update terakhir. TTL 30 menit, anti request ganda. */
async function getUpdateMap(): Promise<Map<string, number>> {
  const now = Date.now();
  if (updateMapCache && now - updateMapCache.fetchedAt < UPDATE_MAP_TTL_MS) {
    return updateMapCache.map;
  }

  if (!updateMapInFlight) {
    updateMapInFlight = buildUpdateMap()
      .then((map) => {
        // Simpan hanya kalau berhasil. Kalau gagal, pakai cache lama.
        if (map.size > 0) {
          updateMapCache = { fetchedAt: Date.now(), map };
          return map;
        }
        return updateMapCache?.map ?? map;
      })
      .catch((err) => {
        fetchWarn(
          '[komiku] gagal membangun peta tanggal:',
          err instanceof Error ? err.message : err
        );
        return updateMapCache?.map ?? new Map<string, number>();
      })
      .finally(() => {
        updateMapInFlight = null;
      });
  }

  return updateMapInFlight;
}

/** Isi `latest_chapter_time` untuk kartu yang belum punya tanggal. */
async function attachUpdateDates(
  items: ComicCard[],
  preloadedMap?: Map<string, number>
): Promise<ComicCard[]> {
  if (!items.length) return items;

  const map = preloadedMap ?? (await getUpdateMap());
  if (map.size === 0) return items;

  return items.map((item) => {
    if (typeof item.latest_chapter_time === 'number') return item;
    const ts = map.get(item.slug);
    return ts === undefined
      ? item
      : { ...item, latest_chapter_time: ts, latest_chapter_precision: 'date' };
  });
}

/** Simpan tanggal chapter terbaru dari halaman detail (lebih akurat). */
function rememberUpdateDate(slug: string, ts: number | undefined): void {
  if (!slug || ts === undefined || !updateMapCache) return;
  const prev = updateMapCache.map.get(slug);
  if (prev === undefined || ts > prev) updateMapCache.map.set(slug, ts);
}

// ============================================================
// UTILS
// ============================================================
function formatUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

function extractSlug(urlOrSlug: string): string {
  if (!urlOrSlug) return '';
  return urlOrSlug
    .replace(/^https?:\/\/[^\/]+/, '')
    .replace(/^\/baca\//, '')
    .replace(/^\//, '')
    .replace(/\/$/, '');
}

function parseCard($: cheerio.CheerioAPI, el: any): ComicCard {
  const linkEl = $(el).find('a').first();
  const rawUrl = linkEl.attr('href') || $(el).attr('href') || '';
  const url = formatUrl(rawUrl);
  const slug = extractSlug(rawUrl);

  const title =
    $(el).find('.kmk-kartu-judul').text().trim() ||
    linkEl.attr('title') ||
    '';
  const thumbnail =
    $(el).find('img').attr('src') ||
    $(el).find('img').attr('data-src') ||
    '';
  const meta = $(el)
    .find('.kmk-kartu-meta')
    .text()
    .replace(/\s+/g, ' ')
    .trim();
  const chText = $(el).find('.kmk-kartu-ch').text().trim();

  let genre = '';
  let totalChapters = '';
  if (meta.includes('·')) {
    const parts = meta.split('·');
    genre = parts[0].trim();
    totalChapters = parts[1].trim();
  } else {
    genre = meta;
  }

  return {
    title,
    slug,
    url,
    thumbnail,
    genre,
    total_chapters: totalChapters || chText,
    meta,
    type: 'komiku',
  };
}

// ============================================================
// FUNGSI SCRAPER
// ============================================================
async function getHome(): Promise<HomeResult> {
  // Ambil halaman utama dan sitemap tanggal secara paralel biar tidak
  // mepet batas durasi function di Vercel.
  const [html, updateMap] = await Promise.all([
    fetchHtml(BASE_URL),
    getUpdateMap().catch(() => new Map<string, number>()),
  ]);
  const $ = cheerio.load(html);

  const items: ComicCard[] = [];
  $('.kmk-kartu').each((_, el) => {
    const card = parseCard($, el);
    if (card.title) items.push(card);
  });

  const enriched = await attachUpdateDates(items, updateMap);

  return {
    total: enriched.length,
    latest: enriched.slice(0, 20),
    popular: enriched.slice(20),
    items: enriched,
  };
}

async function getPopular(
  options: { page?: number } = {}
): Promise<ListResult> {
  const page = options.page || 1;
  const pagePath = Number(page) > 1 ? `page/${page}/` : '';
  const targetUrl = `${BASE_URL}/populer/${pagePath}`;

  const html = await fetchHtml(targetUrl);
  const $ = cheerio.load(html);

  const items: ComicCard[] = [];
  $('.kmk-kartu').each((_, el) => {
    const card = parseCard($, el);
    if (card.title) items.push(card);
  });

  return {
    page: Number(page),
    total: items.length,
    items: await attachUpdateDates(items),
  };
}

async function getLatest(page: number = 1): Promise<ListResult> {
  const pageNum = Number(page) || 1;
  const pagePath = pageNum > 1 ? `page/${pageNum}/` : '';
  const targetUrl = `${BASE_URL}/terbaru/${pagePath}`;

  const html = await fetchHtml(targetUrl);
  const $ = cheerio.load(html);

  const items: ComicCard[] = [];
  $('.kmk-kartu').each((_, el) => {
    const card = parseCard($, el);
    if (card.title) items.push(card);
  });

  return {
    page: pageNum,
    total: items.length,
    items: await attachUpdateDates(items),
  };
}

async function search(
  keyword: string,
  options: { page?: number } = {}
): Promise<SearchResult> {
  if (!keyword || typeof keyword !== 'string') {
    throw new Error('Valid search keyword string is required');
  }

  const page = options.page || 1;
  const queryParams = new URLSearchParams({ s: keyword.trim() });
  if (Number(page) > 1) queryParams.set('paged', String(page));

  const targetUrl = `${BASE_URL}/?${queryParams.toString()}`;
  const html = await fetchHtml(targetUrl);
  const $ = cheerio.load(html);

  const results: ComicCard[] = [];
  $('.kmk-kartu').each((_, el) => {
    const card = parseCard($, el);
    if (card.title) results.push(card);
  });

  return {
    keyword: keyword.trim(),
    page: Number(page),
    total: results.length,
    results: await attachUpdateDates(results),
  };
}

async function getByType(
  type: string = 'manhwa',
  options: { page?: number } = {}
): Promise<TypeResult> {
  const cleanType = String(type).trim().toLowerCase();
  const validTypes = ['manga', 'manhwa', 'manhua'];
  const selectedType = validTypes.includes(cleanType) ? cleanType : 'manhwa';

  const page = options.page || 1;
  const pagePath = Number(page) > 1 ? `page/${page}/` : '';
  const targetUrl = `${BASE_URL}/${selectedType}/${pagePath}`;

  const html = await fetchHtml(targetUrl);
  const $ = cheerio.load(html);

  const items: ComicCard[] = [];
  $('.kmk-kartu').each((_, el) => {
    const card = parseCard($, el);
    if (card.title) items.push(card);
  });

  return {
    type: selectedType,
    page: Number(page),
    total: items.length,
    items: await attachUpdateDates(items),
  };
}

async function getByGenre(
  genreSlug: string,
  options: { page?: number } = {}
): Promise<GenreResult> {
  if (!genreSlug || typeof genreSlug !== 'string') {
    throw new Error('Valid genre slug is required');
  }

  const cleanSlug = genreSlug.trim().toLowerCase();
  const page = options.page || 1;
  const pagePath = Number(page) > 1 ? `page/${page}/` : '';
  const targetUrl = `${BASE_URL}/genre/${cleanSlug}/${pagePath}`;

  const html = await fetchHtml(targetUrl);
  const $ = cheerio.load(html);

  const items: ComicCard[] = [];
  $('.kmk-kartu').each((_, el) => {
    const card = parseCard($, el);
    if (card.title) items.push(card);
  });

  return {
    genre: cleanSlug,
    page: Number(page),
    total: items.length,
    items: await attachUpdateDates(items),
  };
}

async function getDetail(slugOrUrl: string): Promise<ComicDetail> {
  if (!slugOrUrl || typeof slugOrUrl !== 'string') {
    throw new Error('Valid manga slug or URL is required');
  }

  let targetUrl = slugOrUrl.trim();
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    const slug = extractSlug(targetUrl);
    targetUrl = `${BASE_URL}/${slug}/`;
  }

  const html = await fetchHtml(targetUrl);
  const $ = cheerio.load(html);

  const rawTitle = $('h1').first().text().trim();
  const title = rawTitle.replace(/^Komik\s+/i, '').trim();
  const slug = extractSlug(targetUrl);

  const thumbnail =
    $('img[src*="poster"]').first().attr('src') ||
    $('img').first().attr('src') ||
    '';

  const metaText = $('p:contains("adalah"), p:contains("bergenre")')
    .first()
    .text()
    .replace(/\s+/g, ' ')
    .trim();

  let type = 'Manga';
  if (/manhwa/i.test(metaText)) type = 'Manhwa';
  else if (/manhua/i.test(metaText)) type = 'Manhua';

  let status = 'Ongoing';
  if (/tamat|completed/i.test(metaText)) status = 'Completed';

  const genres: { name: string; slug: string; url: string }[] = [];
  $('a[href*="/genre/"]').each((_, a) => {
    const gName = $(a).text().trim();
    const gHref = $(a).attr('href') || '';
    if (gName && !genres.some((g) => g.name === gName)) {
      genres.push({
        name: gName,
        slug: extractSlug(gHref),
        url: formatUrl(gHref),
      });
    }
  });

  const synopsis =
    $('p:contains("adalah")').text().trim() || $('p').eq(1).text().trim();

  const chapters: {
    title: string;
    slug: string;
    url: string;
    date?: string;
  }[] = [];

  $('a[href*="/baca/"]').each((_, a) => {
    const chHref = $(a).attr('href') || '';
    if (!chHref.includes(`/baca/${slug}-chapter-`)) return;

    const fullUrl = formatUrl(chHref);

    const titleEl = $(a).find('.kmk-ch-n');
    const titleText =
      titleEl.text().trim() ||
      $(a).text().replace(/\s+/g, ' ').trim();

    const timeEl = $(a).find('time.kmk-ch-t, time');
    const dateText =
      timeEl.text().trim() || timeEl.attr('datetime') || '';

    // Link yang sama bisa muncul 2×: tombol "Chapter Terbaru" di atas
    // (tanpa <time>) lalu item di daftar chapter (ada <time>). Simpan
    // versi yang punya tanggal supaya `last_updated` tetap akurat.
    const existing = chapters.find((c) => c.url === fullUrl);
    if (existing) {
      if (!existing.date && dateText) existing.date = dateText;
      return;
    }

    chapters.push({
      title: titleText,
      slug: extractSlug(chHref),
      url: fullUrl,
      date: dateText || undefined,
    });
  });

  // Tanggal update terakhir = item PERTAMA daftar chapter (urutan "Terbaru dulu").
  // Jangan pakai nilai maksimum: sebagian judul punya chapter lama yang tanggalnya
  // di-reset ke masa kini (contoh nyata: Chapter 01 = 1 Sep 2026), sehingga max()
  // bisa menunjuk chapter lama, bukan chapter terbaru.
  const firstListTime = $('.kmk-ch-list time').first();
  const latestChapterTs =
    parseDate(firstListTime.attr('datetime') || firstListTime.text().trim()) ??
    parseDate(chapters.find((c) => c.date)?.date);

  // Perbarui peta tanggal dengan data yang lebih akurat dari halaman detail.
  rememberUpdateDate(slug, latestChapterTs);

  return {
    title,
    slug,
    url: targetUrl,
    thumbnail,
    type,
    status,
    genres,
    synopsis,
    first_chapter: chapters.length ? chapters[0] : null,
    latest_chapter: chapters.length ? chapters[1] || chapters[0] : null,
    total_chapters: chapters.length,
    chapters,
    last_updated: latestChapterTs,
    last_updated_precision: 'date',
  };
}

async function getChapter(slugOrUrl: string): Promise<ChapterResult> {
  if (!slugOrUrl || typeof slugOrUrl !== 'string') {
    throw new Error('Valid chapter slug or URL is required');
  }

  let targetUrl = slugOrUrl.trim();
  const slug = extractSlug(targetUrl);

  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = `${BASE_URL}/baca/${slug}/`;
  }

  let html: string;
  try {
    html = await fetchHtml(targetUrl);
  } catch (err) {
    try {
      const detail = await getDetail(slug);
      if (detail?.first_chapter?.url) {
        targetUrl = detail.first_chapter.url;
        html = await fetchHtml(targetUrl);
      } else {
        throw err;
      }
    } catch {
      throw new Error(`Chapter "${slugOrUrl}" tidak ditemukan.`);
    }
  }

  const $ = cheerio.load(html);
  const title = $('h1').first().text().trim();

  let prevChapterUrl: string | null = null;
  let nextChapterUrl: string | null = null;
  let mangaUrl: string | null = null;

  $('a').each((_, a) => {
    const text = $(a).text().trim();
    const cls = ($(a).attr('class') || '').toLowerCase();
    const rel = ($(a).attr('rel') || '').toLowerCase();
    const rawHref = $(a).attr('href') || '';
    const href = formatUrl(rawHref);

    if (!href) return;

    const isPrev =
      cls.includes('prev') || rel === 'prev' ||
      text.includes('Sebelumnya') || text.includes('‹') || text.includes('«');
    const isNext =
      cls.includes('next') || rel === 'next' ||
      text.includes('Selanjutnya') || text.includes('›') || text.includes('»');
    const isMangaLink =
      text.includes('Semua Chapter') ||
      text.includes('Daftar Chapter') ||
      text.includes('Kembali ke Komik');

    if (isPrev && !prevChapterUrl) prevChapterUrl = href;
    else if (isNext && !nextChapterUrl) nextChapterUrl = href;
    else if (isMangaLink && !mangaUrl) mangaUrl = href.replace(/#chapter$/, '');
  });

  if (!nextChapterUrl || !prevChapterUrl) {
    const mangaSlugMatch = slug.match(/^(.+?)-chapter-\d+$/);
    const mangaSlug = mangaUrl
      ? extractSlug(mangaUrl)
      : mangaSlugMatch
        ? mangaSlugMatch[1]
        : null;

    if (mangaSlug) {
      try {
        const detail = await getDetail(mangaSlug);
        const currentSlug = extractSlug(targetUrl);
        const idx = detail.chapters.findIndex((c) => c.slug === currentSlug);

        if (idx >= 0) {
          if (!nextChapterUrl && idx + 1 < detail.chapters.length) {
            nextChapterUrl = detail.chapters[idx + 1].url;
          }
          if (!prevChapterUrl && idx > 0) {
            prevChapterUrl = detail.chapters[idx - 1].url;
          }
        }
        if (!mangaUrl && detail.url) mangaUrl = detail.url;
      } catch (err) {
        fetchWarn('[komiku] Fallback getDetail gagal:', err);
      }
    }
  }

  const images: string[] = [];
  $('img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src');
    if (!src) return;
    if (
      src.includes('logo') ||
      src.includes('favicon') ||
      src.includes('assets') ||
      src.includes('theme') ||
      src.includes('banner') ||
      src.includes('iklan')
    ) {
      return;
    }
    if (src.startsWith('http')) images.push(src.trim());
  });

  return {
    title,
    slug: extractSlug(targetUrl),
    url: targetUrl,
    manga_url: mangaUrl,
    prev_chapter_url: prevChapterUrl,
    next_chapter_url: nextChapterUrl,
    total_images: images.length,
    images,
  };
}

async function getRandom(options: { detail?: boolean } = {}) {
  const home = await getHome();
  const items = home.items || [];
  if (!items.length) {
    throw new Error('No comics available to pick from');
  }

  const randomItem = items[Math.floor(Math.random() * items.length)];
  if (options.detail !== false && randomItem?.slug) {
    return getDetail(randomItem.slug);
  }
  return randomItem;
}

function getGenres(): string[] {
  return [...GENRES];
}

// ============================================================
// EXPORT SOURCE (paling bawah!)
// ============================================================
export const komikuSource: Source & {
  getGenres: () => string[];
  GENRES: string[];
} = {
  id: 'komiku',
  name: 'Komiku',
  baseUrl: BASE_URL,
  getHome,
  getLatest,
  getPopular,
  search,
  getByType,
  getByGenre,
  getDetail,
  getChapter,
  getRandom,
  getGenres,
  GENRES,
};

export {
  getHome,
  getLatest,
  getPopular,
  search,
  getByType,
  getByGenre,
  getDetail,
  getChapter,
  getRandom,
  getGenres,
};
