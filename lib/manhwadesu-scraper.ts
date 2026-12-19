import * as cheerio from 'cheerio';
import { getManhwadesuBaseUrl } from './manhwadesu-base';
import { upstreamFetch, fetchViaReader } from './upstream-fetch';

// Domain upstream bisa berganti-ganti (blokir Kominfo), jadi bisa
// dioverride lewat env MANHWADESU_BASE_URL di .env.local.
// Nilai lokal/aplikasi sendiri otomatis ditolak (lihat manhwadesu-base.ts).
// Default saat ini: https://manhwadesu.email (manhwadesu.rest dialihkan ke sini).
const BASE_URL = getManhwadesuBaseUrl();

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml,application/xml;q=0.9,text/xml;q=0.8,*/*;q=0.7',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface FeedItem {
  title: string;
  link: string;
  date: string;
  category: string;
  description: string;
  contentHtml: string;
  thumbnail: string;
}

function cleanText(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function htmlToText(html: string): string {
  if (!html) return '';
  try {
    return cleanText(cheerio.load(`<div>${html}</div>`)('div').text());
  } catch {
    return cleanText(html.replace(/<[^>]+>/g, ' '));
  }
}

function unwrapCdata(value: string): string {
  return value.replace(/<!\[CDATA\[/g, '').replace(/\]\]>/g, '');
}

function tagContent(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(re);
  return match ? match[1] : '';
}

function extractSlug(value: string): string {
  return String(value || '')
    .trim()
    .replace(/^manhwadesu:/i, '')
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/^(?:\/)?komik\//i, '')
    .replace(/^\/+|\/+$/g, '');
}

function toHttps(value: string): string {
  return value.replace(/^http:\/\//i, 'https://');
}

function formatUrl(path: string): string {
  const value = (path || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return toHttps(value);
  if (value.startsWith('//')) return `https:${value}`;
  return `${BASE_URL}${value.startsWith('/') ? '' : '/'}${value}`;
}

function normalizeChapterLabel(value: string): string {
  const text = cleanText(value);
  const match = text.match(/(?:chapter|ch\.?)\s*([\d.]+)/i);
  return match ? `Chapter ${match[1]}` : text;
}

function pickImage(imgEl: cheerio.Cheerio<any>): string {
  const srcset = imgEl.attr('data-lazy-srcset') || imgEl.attr('srcset') || '';
  const candidates = [
    imgEl.attr('data-lazy-src'),
    imgEl.attr('data-src'),
    imgEl.attr('data-original'),
    imgEl.attr('src'),
    srcset.split(',')[0]?.trim().split(/\s+/)[0],
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    let url = candidate.trim();
    if (!url || url.startsWith('data:')) continue;
    if (url.startsWith('//')) url = `https:${url}`;
    if (url.startsWith('/')) url = `${BASE_URL}${url}`;
    url = toHttps(url);
    return url;
  }
  return '';
}

function parseFeedItems(xml: string): FeedItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const items: FeedItem[] = [];

  for (const block of blocks) {
    const rawTitle = unwrapCdata(tagContent(block, 'title'));
    const link = toHttps(cleanText(unwrapCdata(tagContent(block, 'link'))));
    if (!link) continue;

    const rawDesc = unwrapCdata(tagContent(block, 'description'));
    const mediaMatch = block.match(/<media:content\b[^>]*\burl=["']([^"']+)["']/i);
    const thumbnail = mediaMatch
      ? toHttps(mediaMatch[1].replace(/&amp;/g, '&'))
      : '';

    items.push({
      title: htmlToText(rawTitle),
      link,
      date: cleanText(unwrapCdata(tagContent(block, 'pubDate'))),
      category: htmlToText(unwrapCdata(tagContent(block, 'category'))),
      description: htmlToText(rawDesc),
      contentHtml: unwrapCdata(tagContent(block, 'content:encoded')),
      thumbnail,
    });
  }

  return items;
}

async function fetchFeedXml(url: string, retries = 1): Promise<string> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await upstreamFetch(url, {
        headers: HEADERS,
        signal: controller.signal,
        redirect: 'follow',
      });

      if (res.ok) {
        const text = await res.text();
        if (
          text &&
          !/Just a moment|challenge-platform|Attention Required!/i.test(
            text.slice(0, 2000)
          )
        ) {
          return text;
        }
        lastError = new Error('Feed diblokir upstream');
        break;
      } else {
        lastError = new Error(`HTTP ${res.status}`);
        if (res.status === 404 || res.status === 400 || res.status === 403 || res.status === 429) break;
      }
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : '';
      if (/HTTP 404/.test(message)) break;
    } finally {
      clearTimeout(timer);
    }

    if (attempt < retries) await sleep(400 * (attempt + 1));
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  if (!/HTTP 404/.test(reason)) {
    const fallback = await fetchViaReader(url, 'html');
    if (fallback) return fallback;
  }

  if (!/HTTP 404/.test(reason)) {
    console.error(`[manhwadesu] fetch gagal: ${url} - ${reason}`);
  }
  throw lastError instanceof Error ? lastError : new Error('Fetch failed');
}

function feedQuery(params: Record<string, string | number>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === '' || value === undefined || value === null) continue;
    qs.set(key, String(value));
  }
  const query = qs.toString();
  return query ? `?${query}` : '';
}

function seriesFeedUrl(params: Record<string, string | number> = {}): string {
  return `${BASE_URL}/komik/feed/${feedQuery(params)}`;
}

function chapterFeedUrl(params: Record<string, string | number> = {}): string {
  return `${BASE_URL}/feed/${feedQuery(params)}`;
}

function chapterBaseSlug(item: FeedItem): string {
  const slug = extractSlug(item.link);
  const match = slug.match(/^(.+?)-chapter-([\d.]+)/i);
  return match ? match[1] : '';
}

async function loadLatestChapterMap(pages = 2): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const xmls = await Promise.all(
      Array.from({ length: pages }, (_, index) => {
        const page = index + 1;
        return fetchFeedXml(
          chapterFeedUrl(page > 1 ? { paged: page } : {})
        ).catch(() => '');
      })
    );
    for (const xml of xmls) {
      for (const item of parseFeedItems(xml)) {
        const base = chapterBaseSlug(item).toLowerCase();
        if (!base || map.has(base)) continue;
        map.set(base, normalizeChapterLabel(item.title));
      }
    }
  } catch {
    // abaikan; kartu tetap bisa tampil tanpa label chapter terbaru
  }
  return map;
}

function seriesItemToCard(item: FeedItem, latestMap?: Map<string, string>) {
  const slug = extractSlug(item.link);
  return {
    title: item.title,
    slug,
    url: formatUrl(item.link) || formatUrl(`/komik/${slug}/`),
    thumbnail: item.thumbnail,
    latest_chapter: latestMap?.get(slug.toLowerCase()) || '',
  };
}

function dedupeItems(items: FeedItem[]): FeedItem[] {
  const seen = new Set<string>();
  const result: FeedItem[] = [];
  for (const item of items) {
    const key = extractSlug(item.link);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export async function getHome(page = 1) {
  const pageNum = Math.max(1, Number(page) || 1);
  const feedPageA = (pageNum - 1) * 2 + 1;
  const feedPageB = feedPageA + 1;

  const [xmlA, xmlB, latestMap] = await Promise.all([
    fetchFeedXml(seriesFeedUrl(feedPageA > 1 ? { paged: feedPageA } : {})),
    fetchFeedXml(seriesFeedUrl({ paged: feedPageB })).catch(() => ''),
    loadLatestChapterMap(2),
  ]);

  const items = dedupeItems([
    ...parseFeedItems(xmlA),
    ...parseFeedItems(xmlB),
  ]).map((item) => seriesItemToCard(item, latestMap));

  if (items.length === 0) {
    throw new Error('Data komik Manhwadesu kosong');
  }

  return { page: pageNum, total: items.length, items };
}

export async function getDetail(slugOrUrl: string) {
  const slug = extractSlug(slugOrUrl);
  const query = slug.replace(/-/g, ' ');

  const [seriesXml, chapterItems] = await Promise.all([
    fetchFeedXml(seriesFeedUrl({ s: query })).catch(() => ''),
    loadSeriesChapterItems(slug),
  ]);

  const seriesItems = parseFeedItems(seriesXml);
  const seriesItem =
    seriesItems.find(
      (item) => extractSlug(item.link).toLowerCase() === slug.toLowerCase()
    ) || seriesItems[0];

  const title =
    seriesItem?.title ||
    slug
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const chapters: {
    title: string;
    slug: string;
    url: string;
    date?: string;
  }[] = [];
  const seenChapters = new Set<string>();
  const slugLower = slug.toLowerCase();

  for (const item of chapterItems) {
    const chapterSlug = extractSlug(item.link);
    if (!chapterSlug || seenChapters.has(chapterSlug)) continue;
    if (chapterBaseSlug(item).toLowerCase() !== slugLower) continue;
    seenChapters.add(chapterSlug);
    chapters.push({
      title: normalizeChapterLabel(item.title) || chapterSlug,
      slug: chapterSlug,
      url: formatUrl(item.link),
      date: item.date || undefined,
    });
  }

  return {
    title,
    slug,
    url: seriesItem?.link || formatUrl(`/komik/${slug}/`),
    thumbnail: seriesItem?.thumbnail || '',
    synopsis: seriesItem?.description || '',
    info: { type: 'Manhwa', status: 'Ongoing' },
    genres: [] as { name: string; slug: string; url: string }[],
    total_chapters: chapters.length,
    chapters,
  };
}

async function fetchChapterPage(slug: string, page: number): Promise<FeedItem[]> {
  const params: Record<string, string | number> = { category_name: slug };
  if (page > 1) params.paged = page;
  const xml = await fetchFeedXml(chapterFeedUrl(params), 0);
  return parseFeedItems(xml);
}

async function loadSeriesChapterItems(slug: string, maxPages = 30): Promise<FeedItem[]> {
  const all: FeedItem[] = [];
  const batchSize = 4;
  let page = 1;

  while (page <= maxPages) {
    const pages: number[] = [];
    for (let p = page; p <= Math.min(page + batchSize - 1, maxPages); p++) {
      pages.push(p);
    }
    const batch = await Promise.all(
      pages.map((p) =>
        fetchChapterPage(slug, p).catch(() => null as FeedItem[] | null)
      )
    );

    let reachedEnd = false;
    for (const items of batch) {
      if (!items) {
        reachedEnd = true;
        continue;
      }
      all.push(...items);
      if (items.length < 10) reachedEnd = true;
    }
    if (reachedEnd) break;
    page += batchSize;
  }

  return all;
}

async function findChapter(baseSlug: string, chapterSlug: string) {
  const target = chapterSlug.toLowerCase();
  const maxPages = 50;
  let items = await fetchChapterPage(baseSlug, 1).catch(() => [] as FeedItem[]);
  if (items.length === 0) return null;

  let page = 1;
  for (;;) {
    const index = items.findIndex(
      (item) => extractSlug(item.link).toLowerCase() === target
    );
    if (index >= 0) {
      return {
        item: items[index],
        prevItem: items[index + 1] || null,
        nextItem: items[index - 1] || null,
        atFirst: index === items.length - 1 && items.length < 10,
        atLatest: index === 0 && page === 1,
      };
    }

    if (items.length < 10 || page >= maxPages) break;

    const batchPages: number[] = [];
    for (let p = page + 1; p <= Math.min(page + 6, maxPages); p++) {
      batchPages.push(p);
    }
    const batch = await Promise.all(
      batchPages.map((p) =>
        fetchChapterPage(baseSlug, p).catch(() => [] as FeedItem[])
      )
    );

    let reachedEnd = false;
    for (let i = 0; i < batch.length; i++) {
      const pageItems = batch[i];
      const foundIndex = pageItems.findIndex(
        (item) => extractSlug(item.link).toLowerCase() === target
      );
      if (foundIndex >= 0) {
        return {
          item: pageItems[foundIndex],
          prevItem: pageItems[foundIndex + 1] || null,
          nextItem: pageItems[foundIndex - 1] || null,
          atFirst:
            foundIndex === pageItems.length - 1 && pageItems.length < 10,
          atLatest: false,
        };
      }
      if (pageItems.length < 10) reachedEnd = true;
    }

    if (reachedEnd) break;
    page = batchPages[batchPages.length - 1];
    items = batch[batch.length - 1] || [];
  }

  return null;
}

export async function getChapter(slugOrUrl: string) {
  let slug = String(slugOrUrl || '').trim();
  if (/^https?:\/\//i.test(slug)) slug = extractSlug(slug);
  slug = slug.replace(/^\/+|\/+$/g, '');

  const match = slug.match(/^(.+?)-chapter-([\d.]+)/i);
  if (!match) throw new Error(`Slug chapter tidak valid: ${slugOrUrl}`);

  const baseSlug = match[1];
  const found = await findChapter(baseSlug, slug);
  if (!found) throw new Error(`Chapter "${slugOrUrl}" tidak ditemukan.`);

  const item = found.item;
  const $ = cheerio.load(item.contentHtml || '');
  const images: string[] = [];

  $('img').each((_, el) => {
    const src = pickImage($(el));
    if (src && /^https?:\/\//i.test(src)) images.push(src);
  });

  const uniqueImages = [...new Set(images)];

  return {
    title: item.title || slug,
    url: item.link || formatUrl(`/${slug}/`),
    total_images: uniqueImages.length,
    images: uniqueImages,
    prev_url: found.prevItem?.link || null,
    next_url: found.nextItem?.link || null,
    at_first_chapter: found.atFirst,
    at_latest_chapter: found.atLatest,
  };
}

export async function getPopular() {
  const sortParams = { orderby: 'comment_count', order: 'desc' };
  const [xmlA, xmlB] = await Promise.all([
    fetchFeedXml(seriesFeedUrl(sortParams)).catch(() => ''),
    fetchFeedXml(seriesFeedUrl({ ...sortParams, paged: 2 })).catch(() => ''),
  ]);

  let items = dedupeItems([
    ...parseFeedItems(xmlA),
    ...parseFeedItems(xmlB),
  ]).map((item) => seriesItemToCard(item));

  if (items.length === 0) {
    const home = await getHome(1);
    items = home.items;
  }

  return { total: items.length, items };
}

export async function search(keyword: string, page = 1) {
  const clean = keyword.trim();
  const pageNum = Math.max(1, Number(page) || 1);
  if (!clean) return { page: pageNum, total: 0, items: [] as any[] };

  const params: Record<string, string | number> = { s: clean };
  if (pageNum > 1) params.paged = pageNum;

  const [xml, latestMap] = await Promise.all([
    fetchFeedXml(seriesFeedUrl(params)),
    loadLatestChapterMap(1),
  ]);

  const items = parseFeedItems(xml).map((item) =>
    seriesItemToCard(item, latestMap)
  );

  return { page: pageNum, total: items.length, items };
}

export async function getByGenre(slug: string, page = 1) {
  const pageNum = Math.max(1, Number(page) || 1);
  const clean = String(slug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return { page: pageNum, total: 0, items: [] as any[] };

  const query = pageNum > 1 ? `?paged=${pageNum}` : '';
  const url = `${BASE_URL}/genres/${encodeURIComponent(clean)}/feed/${query}`;

  try {
    const xml = await fetchFeedXml(url);
    const items = parseFeedItems(xml).map((item) => seriesItemToCard(item));
    return { page: pageNum, total: items.length, items };
  } catch {
    return { page: pageNum, total: 0, items: [] as any[] };
  }
}

export async function getRandom() {
  const xml = await fetchFeedXml(seriesFeedUrl());
  const items = parseFeedItems(xml).map((item) => seriesItemToCard(item));
  if (!items.length) throw new Error('Tidak ada komik');
  return items[Math.floor(Math.random() * items.length)];
}
