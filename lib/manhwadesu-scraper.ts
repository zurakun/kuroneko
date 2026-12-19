import * as cheerio from 'cheerio';
import { getManhwadesuBaseUrl } from './manhwadesu-base';
import { fetchWarn } from './log';
import { upstreamFetch } from './upstream-fetch';

// Domain upstream bisa berganti-ganti (blokir Kominfo), jadi bisa
// dioverride lewat env MANHWADESU_BASE_URL di .env.local.
// Nilai lokal/aplikasi sendiri otomatis ditolak (lihat manhwadesu-base.ts).
// Default saat ini: https://manhwadesu.email (manhwadesu.rest dialihkan ke sini).
const BASE_URL = getManhwadesuBaseUrl();

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Upgrade-Insecure-Requests': '1'
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function fetchWithRetry(url: string, options: any = {}, retries = 2): Promise<Response> {
  let lastError: unknown = null;
  for (let i = 0; i < retries; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await upstreamFetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
      clearTimeout(timer);
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) return res;
        throw new Error(`HTTP ${res.status}`);
      }
      return res;
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err;
      if (i === retries - 1) break;
      await sleep(Math.pow(2, i) * 1000);
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  console.error(`[manhwadesu] fetch gagal: ${url} — ${reason}`);
  throw lastError instanceof Error ? lastError : new Error('Fetch failed');
}

function cleanText(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function formatUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return `${BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

function extractSlug(url: string): string {
  return (url || '')
    .replace(/^https?:\/\/[^/]+/, '')
    .replace(/^\/komik\//, '')
    .replace(/^\//, '')
    .replace(/\/$/, '');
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

function normalizeChapterLabel(value: string): string {
  const text = cleanText(value);
  const match = text.match(/(?:chapter|ch\.?)\s*([\d.]+)/i);
  return match ? `Chapter ${match[1]}` : text;
}

function parseComicList($: cheerio.CheerioAPI): any[] {
  const items: any[] = [];
  const seen = new Set<string>();

  const add = (raw: {
    title?: string;
    href?: string;
    img?: string;
    latest_chapter?: string;
  }) => {
    const href = (raw.href || '').trim();
    const title = cleanText(raw.title);
    if (!href || !title) return;

    const slug = extractSlug(href);
    if (!slug || seen.has(slug)) return;
    seen.add(slug);

    items.push({
      title,
      slug,
      url: formatUrl(href),
      thumbnail: raw.img || '',
      latest_chapter: normalizeChapterLabel(raw.latest_chapter || ''),
    });
  };

  // Theme baru (mdreader): grid kartu di Komik Update, hasil search, genre.
  $('.md-card').each((_, el) => {
    const card = $(el);
    const linkEl = card.find('a.md-card-title').first();
    const href =
      linkEl.attr('href') ||
      card.find('a.md-card-cover').first().attr('href') ||
      card.find('a').first().attr('href') ||
      '';
    const title =
      linkEl.text() ||
      card.find('.md-card-cover img').attr('alt') ||
      '';
    const img = pickImage(card.find('.md-card-cover img').first());
    const latest =
      card.find('.md-ch-list li a .chapternum, .md-ch-list li a span').first().text() ||
      card.find('.md-card-meta').text();

    add({ title, href, img, latest_chapter: latest });
  });

  // Theme baru: rail horizontal (Manhwa / Manga / Trending).
  $('a.md-pcard').each((_, el) => {
    const card = $(el);
    const href = card.attr('href') || '';
    const title =
      card.find('.md-pcard-title').text() ||
      card.find('.md-pcard-cover img').attr('alt') ||
      '';
    const img = pickImage(card.find('.md-pcard-cover img').first());
    const latest =
      card.find('.md-pcard-meta b').first().text() ||
      card.find('.md-pcard-meta').text();

    add({ title, href, img, latest_chapter: latest });
  });

  // Theme baru: sidebar Trending.
  $('.md-trend').each((_, el) => {
    const card = $(el);
    const linkEl = card.find('a.md-trend-title').first();
    const href =
      linkEl.attr('href') ||
      card.find('a.md-trend-cover').first().attr('href') ||
      '';
    const title =
      linkEl.text() ||
      card.find('.md-trend-cover img').attr('alt') ||
      '';
    const img = pickImage(card.find('.md-trend-cover img').first());
    const latest = card.find('.md-trend-ch').text();

    add({ title, href, img, latest_chapter: latest });
  });

  // Theme lama: .listupd .bs
  $('.listupd .bs').each((_, el) => {
    const card = $(el);
    const linkEl = card.find('.bsx a').first();
    const href = linkEl.attr('href') || '';
    const title = card.find('.bigor .tt').text();
    const img = pickImage(card.find('.limit img').first());
    const latest = card.find('.adds .epxs').text();

    add({ title, href, img, latest_chapter: latest });
  });

  // Theme lama: .listupd .utao
  if (items.length === 0) {
    $('.listupd .utao').each((_, el) => {
      const card = $(el);
      const linkEl = card.find('.luf a.series').first();
      const href = linkEl.attr('href') || '';
      const title = card.find('.luf h4').text();
      const img = pickImage(card.find('.imgu img').first());
      const latest = card.find('.luf ul li a').first().text();

      add({ title, href, img, latest_chapter: latest });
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
  const items = parseComicList($);
  return { page: pageNum, total: items.length, items };
}

export async function getDetail(slugOrUrl: string) {
  const slug = extractSlug(slugOrUrl);
  const url = slugOrUrl.startsWith('http') ? slugOrUrl : `${BASE_URL}/komik/${slug}/`;
  const res = await fetchWithRetry(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`Gagal ambil detail (${res.status})`);
  const $ = cheerio.load(await res.text());

  const title = cleanText($('.entry-title').first().text() || $('h1').first().text());

  let thumbnail =
    pickImage($('.md-sh-cover img').first()) ||
    pickImage($('.thumb img').first()) ||
    cleanText($('meta[property="og:image"]').attr('content'));

  if (thumbnail.startsWith('data:')) thumbnail = '';

  const synopsis = cleanText(
    $('.md-sh-syn').first().text() || $('.entry-content p').first().text()
  );

  const info: any = {};
  const typePill = cleanText($('.md-sh-tags a.md-pill').first().text());
  if (typePill) info.type = typePill;

  const statusEl = $('.md-sh-tags .md-pill-st').first();
  if (statusEl.length) {
    info.status = cleanText(statusEl.clone().children().remove().end().text());
  }

  // Theme lama: .spe span
  $('.spe span').each((_, el) => {
    const text = cleanText($(el).text());
    if (text.includes('Status')) info.status = text.replace('Status:', '').trim();
    if (text.includes('Tipe')) info.type = text.replace('Tipe:', '').trim();
  });

  const genres: any[] = [];
  $('a[href*="/genres/"], a[href*="/genre/"]').each((_, el) => {
    const name = cleanText($(el).text());
    const href = $(el).attr('href') || '';
    const slugPart = (href.split(/\/genres?\//)[1] || '').replace(/\/+$/, '');
    if (name && slugPart && !genres.some(g => g.name === name)) {
      genres.push({ name, slug: slugPart, url: formatUrl(href) });
    }
  });

  const chapters: any[] = [];
  const seenChapters = new Set<string>();

  const pushChapter = (el: any) => {
    const li = $(el);
    const link = li.find('.eph-num a').first().length
      ? li.find('.eph-num a').first()
      : li.find('a').first();
    const chHref = link.attr('href') || '';
    if (!chHref || chHref.startsWith('#') || !/-chapter-\d/i.test(chHref)) return;
    if (seenChapters.has(chHref)) return;
    seenChapters.add(chHref);

    const titleText =
      cleanText(li.find('.chapternum').text()) ||
      cleanText(link.text()) ||
      chHref.split('/').filter(Boolean).pop() ||
      '';

    const dateEl = li.find('time.chapterdate, .chapterdate').first();
    const date = cleanText(dateEl.attr('datetime') || dateEl.text());

    chapters.push({
      title: titleText,
      slug: extractSlug(chHref),
      url: formatUrl(chHref),
      date: date || undefined,
    });
  };

  // Theme baru: .eplister.md-chbox ul.md-chlist li; theme lama: .eplister li > .eph-num a
  $('.eplister li').each((_, el) => pushChapter(el));

  // Fallback theme lain: ambil semua anchor chapter.
  if (chapters.length === 0) {
    $('a[href*="-chapter-"]').each((_, el) => {
      const anchor = $(el);
      const chHref = anchor.attr('href') || '';
      if (!chHref || chHref.startsWith('#') || !/-chapter-\d/i.test(chHref)) return;
      if (seenChapters.has(chHref)) return;
      seenChapters.add(chHref);

      const titleText =
        cleanText(anchor.find('.chapternum').text()) ||
        cleanText(anchor.text()) ||
        chHref.split('/').filter(Boolean).pop() ||
        '';
      const parent = anchor.closest('li');
      const dateEl = parent.find('time.chapterdate, .chapterdate, time').first();
      const date = cleanText(dateEl.attr('datetime') || dateEl.text()) ||
        cleanText(anchor.parent().find('.dt, time, .chapterdate').text());

      chapters.push({
        title: titleText,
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

  const title = cleanText($('.entry-title').first().text() || $('h1').first().text());

  let images: string[] = [];
  let prevUrl: string | null = null;
  let nextUrl: string | null = null;

  const cleanImages = (list: unknown): string[] => {
    if (!Array.isArray(list)) return [];
    return list
      .map((src) => String(src).replace(/\\\//g, '/').trim())
      .filter((src) => /^https?:\/\//i.test(src));
  };

  // Theme baru (mdreader): <script type="application/json" id="md-reader-json">
  const jsonMatch = html.match(
    /<script[^>]*id=["']md-reader-json["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (jsonMatch) {
    try {
      const data = JSON.parse(jsonMatch[1]) as {
        sources?: { source?: string; images?: string[] }[];
        prevUrl?: string;
        nextUrl?: string;
      };
      images = cleanImages(data.sources?.[0]?.images);
      prevUrl = data.prevUrl || null;
      nextUrl = data.nextUrl || null;
    } catch (err) {
      fetchWarn('[manhwadesu] gagal parse md-reader-json:', err);
    }
  }

  // Theme lama: ts_reader.run({...})
  if (images.length === 0) {
    const readerMatch = html.match(/ts_reader\.run\((\{[\s\S]*?\})\);/);
    if (readerMatch) {
      try {
        const data = JSON.parse(readerMatch[1]) as {
          sources?: { source?: string; images?: string[] }[];
          prevUrl?: string;
          nextUrl?: string;
        };

        images = cleanImages(data.sources?.[0]?.images);
        prevUrl = data.prevUrl || null;
        nextUrl = data.nextUrl || null;
      } catch (err) {
        fetchWarn('[manhwadesu] gagal parse ts_reader:', err);
      }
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
        /logo|favicon|button|icon|avatar|emoji|banner|iklan|ads|thumbnail|noimg|histats|yandex|blogspot|partner/i.test(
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
  const popularUrl = `${BASE_URL}/komik/?order=popular`;
  let html = '';
  try {
    const res = await fetchWithRetry(popularUrl, { headers: HEADERS });
    if (res.ok) html = await res.text();
  } catch (err) {
    fetchWarn('[manhwadesu] gagal ambil halaman populer:', err);
  }

  if (!html) {
    const res = await fetchWithRetry(BASE_URL, { headers: HEADERS });
    if (!res.ok) throw new Error(`Gagal ambil popular (${res.status})`);
    html = await res.text();
  }

  const $ = cheerio.load(html);
  const items = parseComicList($);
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
