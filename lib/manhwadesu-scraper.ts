import * as cheerio from 'cheerio';
import { getManhwadesuBaseUrl } from './manhwadesu-base';
import { fetchWarn } from './log';

// Domain upstream bisa berganti-ganti (blokir Kominfo), jadi bisa
// dioverride lewat env MANHWADESU_BASE_URL di .env.local.
// Nilai lokal/aplikasi sendiri otomatis ditolak (lihat manhwadesu-base.ts).
const BASE_URL = getManhwadesuBaseUrl();

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function fetchWithRetry(url: string, options: any = {}, retries = 2): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) return res;
        throw new Error(`HTTP ${res.status}`);
      }
      return res;
    } catch (err: any) {
      clearTimeout(timer);
      if (i === retries - 1) throw err;
      await sleep(Math.pow(2, i) * 1000);
    }
  }
  throw new Error('Fetch failed');
}

function formatUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

function extractSlug(url: string): string {
  if (!url) return '';
  return url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/komik\//, '').replace(/^\//, '').replace(/\/$/, '');
}

/** Ambil URL gambar terbaik dari <img> (lazy-load punya banyak atribut). */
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
    if (url.startsWith('//')) url = 'https:' + url;
    if (url.startsWith('/')) url = BASE_URL + url;
    return url;
  }
  return '';
}

function parseComicList($: cheerio.CheerioAPI): any[] {
  const items: any[] = [];

  $('.listupd .bs').each((_, el) => {
    const linkEl = $(el).find('.bsx a').first();
    const href = linkEl.attr('href') || '';
    const title = $(el).find('.bigor .tt').text().trim();
    const img = pickImage($(el).find('.limit img').first());

    const ch = $(el).find('.adds .epxs').text().trim();
    if (title && href) items.push({ title, slug: extractSlug(href), url: formatUrl(href), thumbnail: img, latest_chapter: ch });
  });
  if (items.length === 0) {
    $('.listupd .utao').each((_, el) => {
      const linkEl = $(el).find('.luf a.series').first();
      const href = linkEl.attr('href') || '';
      const title = $(el).find('.luf h4').text().trim();
      const img = pickImage($(el).find('.imgu img').first());

      const latestChapterEl = $(el).find('.luf ul li a').first();
      if (title && href) items.push({ title, slug: extractSlug(href), url: formatUrl(href), thumbnail: img, latest_chapter: latestChapterEl.text().trim() });
    });
  }
  return items;
}

export async function getHome(page = 1) {
  const pageNum = Number(page) || 1;
  const targetUrl = pageNum > 1 ? `${BASE_URL}/page/${pageNum}/` : BASE_URL;
  const res = await fetchWithRetry(targetUrl, { headers: HEADERS });
  if (!res.ok) throw new Error(`Gagal ambil home (${res.status})`);
  const $ = cheerio.load(await res.text());
  return { page: pageNum, total: parseComicList($).length, items: parseComicList($) };
}

export async function getDetail(slugOrUrl: string) {
  let slug = extractSlug(slugOrUrl);
  const url = slugOrUrl.startsWith('http') ? slugOrUrl : `${BASE_URL}/komik/${slug}/`;
  const res = await fetchWithRetry(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`Gagal ambil detail (${res.status})`);
  const $ = cheerio.load(await res.text());

  const title = $('.entry-title').text().trim() || $('h1').first().text().trim();
  
  let thumbnail = $('.thumb img').attr('src') || $('.thumb img').attr('data-lazy-src') || '';
  if (thumbnail.startsWith('data:')) thumbnail = '';

  const synopsis = $('.entry-content p').text().trim();

  const info: any = {};
  $('.spe span').each((_, el) => {
    const text = $(el).text().trim();
    if (text.includes('Status')) info.status = text.replace('Status:', '').trim();
    if (text.includes('Tipe')) info.type = text.replace('Tipe:', '').trim();
  });

  const genres: any[] = [];
  $('a[href*="/genres/"]').each((_, el) => {
    const name = $(el).text().trim();
    const href = $(el).attr('href') || '';
    if (name && href && !genres.some(g => g.name === name)) {
      genres.push({ name, slug: href.split('/genres/')[1]?.replace('/', '') || '', url: href });
    }
  });

  const chapters: any[] = [];

  // Struktur theme mangareader: .eplister li > .eph-num > a > .chapternum + .chapterdate
  $('.eplister li').each((_, el) => {
    const link = $(el).find('.eph-num a').first();
    const chHref = link.attr('href') || $(el).find('a[href*="-chapter-"]').first().attr('href') || '';
    if (!chHref) return;

    const title =
      $(el).find('.chapternum').text().trim() ||
      link.text().replace(/\s+/g, ' ').trim();
    const date = $(el).find('.chapterdate').text().trim();

    if (!chapters.some((c) => c.url === chHref)) {
      chapters.push({
        title: title || chHref.split('/').filter(Boolean).pop(),
        slug: extractSlug(chHref),
        url: formatUrl(chHref),
        date: date || undefined,
      });
    }
  });

  // Fallback theme lain: ambil semua anchor chapter.
  if (chapters.length === 0) {
    $('a[href*="-chapter-"]').each((_, el) => {
      const chHref = $(el).attr('href') || '';
      if (!chHref) return;
      if (chapters.some((c) => c.url === chHref)) return;

      const title = $(el).text().replace(/\s+/g, ' ').trim();
      const date = $(el).parent().find('.dt, time, .chapterdate').text().trim();

      chapters.push({
        title: title || chHref.split('/').filter(Boolean).pop(),
        slug: extractSlug(chHref),
        url: formatUrl(chHref),
        date: date || undefined,
      });
    });
  }
  return { title, slug, url, thumbnail, synopsis, info, genres, total_chapters: chapters.length, chapters };
}

export async function getChapter(slugOrUrl: string) {
  let slug = slugOrUrl.trim();
  if (slug.startsWith('http')) slug = slug.replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
  const url = `${BASE_URL}/${slug}/`;
  const res = await fetchWithRetry(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} - Cek URL: ${url}`);
  const html = await res.text();
  const $ = cheerio.load(html);

  const title = $('.entry-title').text().trim() || $('h1').text().trim();

  let images: string[] = [];
  let prevUrl: string | null = null;
  let nextUrl: string | null = null;

  // Theme mangareader menaruh daftar gambar di: ts_reader.run({...})
  const readerMatch = html.match(/ts_reader\.run\((\{[\s\S]*?\})\);/);
  if (readerMatch) {
    try {
      const data = JSON.parse(readerMatch[1]) as {
        sources?: { source?: string; images?: string[] }[];
        prevUrl?: string;
        nextUrl?: string;
      };

      const firstSource = data.sources?.[0];
      if (Array.isArray(firstSource?.images)) {
        images = firstSource.images
          .map((src) => String(src).replace(/\\\//g, '/').trim())
          .filter((src) => /^https?:\/\//i.test(src));
      }

      prevUrl = data.prevUrl || null;
      nextUrl = data.nextUrl || null;
    } catch (err) {
      fetchWarn('[manhwadesu] gagal parse ts_reader:', err);
    }
  }

  // Fallback: gambar biasa di halaman (abaikan iklan/logo/ikon).
  if (images.length === 0) {
    $('img').each((_, el) => {
      const src =
        $(el).attr('src') ||
        $(el).attr('data-src') ||
        $(el).attr('data-lazy-src') ||
        $(el).attr('data-original');
      if (!src || src.startsWith('data:')) return;
      if (
        /logo|favicon|button|icon|avatar|emoji|banner|iklan|ads|thumbnail|noimg|histats|yandex|blogspot/i.test(
          src
        )
      ) {
        return;
      }

      let finalSrc = src.trim();
      if (finalSrc.startsWith('//')) finalSrc = 'https:' + finalSrc;
      if (finalSrc.startsWith('/')) finalSrc = BASE_URL + finalSrc;
      if (/^https?:\/\//i.test(finalSrc)) images.push(finalSrc);
    });
  }

  // Fallback terakhir: pola image-1.webp dari og:image, generate 1..N.
  if (images.length === 0) {
    const match = html.match(
      /https?:\/\/[^"'\s\\]+image-1\.(?:webp|jpg|jpeg|png)/i
    );
    if (match) {
      const baseUrl = match[0].split('image-1.')[0];
      const ext = match[0].split('.').pop();
      for (let i = 1; i <= 60; i++) images.push(`${baseUrl}image-${i}.${ext}`);
    }
  }

  images = [...new Set(images)];

  return {
    title,
    url,
    total_images: images.length,
    images,
    prev_url: prevUrl,
    next_url: nextUrl,
  };
}

export async function getPopular() {
  const res = await fetchWithRetry(BASE_URL, { headers: HEADERS });
  if (!res.ok) throw new Error(`Gagal ambil popular (${res.status})`);
  const $ = cheerio.load(await res.text());
  const items: any[] = [];
  $('.popconslide .bs').each((_, el) => {
    const linkEl = $(el).find('.bsx a').first();
    const href = linkEl.attr('href') || '';
    const title = $(el).find('.bigor .tt').text().trim();
    const img = pickImage($(el).find('.limit img').first());
    const ch = $(el).find('.adds .epxs').text().trim();
    if (title && href) items.push({ title, slug: extractSlug(href), url: formatUrl(href), thumbnail: img, latest_chapter: ch });
  });
  return { total: items.length, items };
}

export async function search(keyword: string, page = 1) {
  const pageNum = Number(page) || 1;
  const params = new URLSearchParams({ s: keyword.trim() });
  if (pageNum > 1) params.set('page', String(pageNum));

  const res = await fetchWithRetry(`${BASE_URL}/?${params.toString()}`, {
    headers: HEADERS,
  });
  if (!res.ok) throw new Error(`Gagal cari komik (${res.status})`);

  const $ = cheerio.load(await res.text());
  const items = parseComicList($);
  return { page: pageNum, total: items.length, items };
}

export async function getByGenre(slug: string, page = 1) {
  const pageNum = Number(page) || 1;
  const clean = String(slug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return { page: pageNum, total: 0, items: [] as any[] };

  // Beberapa versi theme pakai /genres/, sebagian /genre/.
  const bases = [`${BASE_URL}/genres/${clean}/`, `${BASE_URL}/genre/${clean}/`];

  for (const base of bases) {
    try {
      const url = pageNum > 1 ? `${base.replace(/\/$/, '')}/page/${pageNum}/` : base;
      const res = await fetchWithRetry(url, { headers: HEADERS });
      if (!res.ok) continue;
      const $ = cheerio.load(await res.text());
      const items = parseComicList($);
      if (items.length) return { page: pageNum, total: items.length, items };
    } catch {
      // coba kandidat berikutnya
    }
  }

  return { page: pageNum, total: 0, items: [] as any[] };
}

export async function getRandom() {
  const randomPage = Math.floor(Math.random() * 10) + 1;
  const home = await getHome(randomPage);
  if (!home.items || home.items.length === 0) throw new Error('Tidak ada komik');
  return home.items[Math.floor(Math.random() * home.items.length)];
}
