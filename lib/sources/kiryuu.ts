import * as cheerio from 'cheerio';
import type { ComicCard, HomeResult, ListResult, SearchResult, TypeResult, GenreResult, ComicDetail, ChapterResult, Genre } from '@/types/komiku';
import type { Source } from './types';

const BASE = 'https://v7.kiryuu.to';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

async function fetchHtml(url: string) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: BASE + '/' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} - ${url}`);
  return await res.text();
}

function slugFromUrl(url: string) { return url.replace(/\/$/, '').split('/').filter(Boolean).pop() || ''; }
function pickImg($img: any) { return $img.attr('src') || $img.attr('data-src') || $img.attr('data-lazy-src') || ''; }

function parseMangaCard($: cheerio.CheerioAPI, el: any): ComicCard {
  const $el = $(el);
  const a = $el.find('a').first();
  const href = a.attr('href') || '';
  return {
    title: a.attr('title') || $el.find('h4, h2, h3').first().text().trim() || '',
    slug: slugFromUrl(href), url: href,
    thumbnail: pickImg($el.find('img.cover-image, img.wp-post-image').first()),
    genre: '', total_chapters: '', meta: '', type: 'kiryuu',
  };
}

async function getHome(): Promise<HomeResult> {
  const $ = cheerio.load(await fetchHtml(BASE + '/'));
  const items: ComicCard[] = [];
  $('.trending-slider .swiper-slide.manga-swipe').each((_, el) => { items.push(parseMangaCard($, el)); });
  return { total: items.length, latest: items.slice(0, 20), popular: items, items };
}

async function getLatest(page: number = 1): Promise<ListResult> {
  const home = await getHome();
  return { page, total: home.latest.length, items: home.latest };
}

async function getPopular(options: { page?: number } = {}): Promise<ListResult> {
  const home = await getHome();
  return { page: 1, total: home.popular.length, items: home.popular };
}

async function search(keyword: string, options: { page?: number } = {}): Promise<SearchResult> {
  const formData = new URLSearchParams();
  formData.append('action', 'advanced_search');
  formData.append('query', keyword);
  formData.append('page', String(options.page || 1));
  formData.append('order', 'popular');

  const res = await fetch(BASE + '/wp-admin/admin-ajax.php', {
    method: 'POST',
    headers: { 'User-Agent': UA, Referer: BASE + '/', 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest' },
    body: formData.toString(),
  });

  const $ = cheerio.load(await res.text());
  const results: ComicCard[] = [];
  $("a[href*='/manga/']").each((_, el) => {
    const $a = $(el); const href = $a.attr('href') || '';
    if (href.includes('/chapter-')) return;
    const title = $a.attr('title') || $a.find('h3,h4').text().trim();
    if (title && href) results.push({ title, slug: slugFromUrl(href), url: href, thumbnail: pickImg($a.find('img').first()), genre: '', total_chapters: '', meta: '', type: 'kiryuu' });
  });
  const unique = Array.from(new Map(results.map(item => [item.slug, item])).values());
  return { keyword, page: options.page || 1, total: unique.length, results: unique };
}

async function getByType(type: string, options: { page?: number } = {}): Promise<TypeResult> { return { type, page: 1, total: 0, items: [] }; }
async function getByGenre(genre: string, options: { page?: number } = {}): Promise<GenreResult> { return { genre, page: 1, total: 0, items: [] }; }

async function getDetail(slug: string): Promise<ComicDetail> {
  const url = `${BASE}/manga/${slug}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const genres: Genre[] = [];
  $('a[itemprop="genre"] span').each((_, el) => {
    const name = $(el).text().trim();
    if (name && !genres.some(g => g.name === name)) genres.push({ name, slug: name.toLowerCase().replace(/\s+/g, '-'), url: '' });
  });
  
  const chapters: any[] = [];
  $('#chapter-list > div[data-chapter-number]').each((_, el) => {
    const $el = $(el); 
    const a = $el.find('a').first(); 
    const href = a.attr('href') || '';
    if (href) {
      const chSlug = slugFromUrl(href);
      const combinedSlug = `${slug}__${chSlug}`;
      chapters.push({ 
        title: $el.find('.flex.flex-row.gap-1 span').first().text().trim(), 
        slug: combinedSlug, 
        url: href 
      });
    }
  });
  
  return {
    title: $('h1[itemprop="name"]').first().text().trim() || $('h1').first().text().trim(),
    slug, url, thumbnail: $('img.wp-post-image').first().attr('src') || '',
    type: 'Manga', status: 'Ongoing', genres, synopsis: $('[itemprop="description"]').last().text().trim(),
    first_chapter: chapters.length ? chapters[chapters.length - 1] : null,
    latest_chapter: chapters.length ? chapters[0] : null,
    total_chapters: chapters.length, chapters,
  };
}

// FUNGSI BARU: Bikin format slug gabungan buat tombol Next/Prev
function makeCombinedSlug(href: string | undefined) {
  if (!href || href === '#') return null;
  const parts = href.split('/').filter(Boolean);
  if (parts.length >= 2) {
    const ch = parts[parts.length - 1];
    const mg = parts[parts.length - 2];
    return `${mg}__${ch}`;
  }
  return null;
}

async function getChapter(slug: string): Promise<ChapterResult> {
  let url = '';
  let mangaSlug = '';
  
  if (slug.includes('__')) {
    const [m, c] = slug.split('__');
    mangaSlug = m;
    url = `${BASE}/manga/${m}/${c}/`;
  } else if (slug.startsWith('http')) {
    url = slug;
  } else {
    url = `${BASE}/${slug}/`;
  }

  const $ = cheerio.load(await fetchHtml(url));
  const images: string[] = [];
  
  $('section[data-image-data] img').each((_, el) => { 
    const src = $(el).attr('src'); 
    if (src && src.startsWith('http')) images.push(src); 
  });

  // LOGIC BARU: Pake makeCombinedSlug buat Next/Prev
  const next_chapter_url = makeCombinedSlug($('a[aria-label="Next"]').attr('href'));
  const prev_chapter_url = makeCombinedSlug($('a[aria-label="Prev"]').attr('href'));

  return {
    title: $('h1').first().text().trim(), 
    slug: slug, 
    url: url, 
    manga_url: mangaSlug ? `/komik/${mangaSlug}` : null,
    prev_chapter_url, 
    next_chapter_url,
    total_images: images.length, 
    images,
  };
}

async function getRandom() { const home = await getHome(); return home.items[Math.floor(Math.random() * home.items.length)]; }

export const kiryuuSource: Source = {
  id: 'kiryuu' as any, name: 'Kiryuu', baseUrl: BASE,
  getHome, getLatest, getPopular, search, getByType, getByGenre, getDetail, getChapter, getRandom,
};
