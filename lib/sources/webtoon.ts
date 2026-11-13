import { createHmac } from 'node:crypto';
import type {
  ComicCard,
  ComicDetail,
  ChapterResult,
  HomeResult,
  ListResult,
  SearchResult,
  TypeResult,
  GenreResult,
  Genre,
} from '@/types/komiku';
import type { Source } from './types';
import { fetchWarn } from '@/lib/log';

// ============================================================
// WEBTOON (LINE Webtoon — API resmi Android)
// ------------------------------------------------------------
// Catatan penting soal API-nya:
//   - Semua request harus ditandatangani HMAC-SHA1 (msgpad + md).
//   - `titleList.json` mengembalikan SELURUH katalog (≈1.676 judul,
//     ±3,8 MB) dalam satu request; parameter weekday diabaikan, jadi
//     tidak ada pagination/filter dari server. Karena itu katalog
//     di-cache di memori dan semua halaman (latest/popular/genre/type)
//     difilter dari cache tersebut.
//   - Endpoint episode yang benar adalah `episodeList` (bukan
//     `titleHomeEpisodeListV3` yang selalu 400 "Data Validation Error").
// ============================================================
const API_BASE = 'https://global.apis.naver.com/lineWebtoon/webtoon';
const IMG_BASE = 'https://webtoon-phinf.pstatic.net';
const SITE_URL = 'https://www.webtoons.com/id';

const HMAC_KEY = Buffer.from(
  'gUtPzJFZch4ZyAGviiyH94P99lQ3pFdRTwpJWDlSGFfwgpr6ses5ALOxWHOIT7R1'
);

const USER_AGENT =
  'nApps (Android 14; SM-G988N; linewebtoon; 26.102.1)';

// ============================================================
// CACHE
// ============================================================
const CATALOG_TTL_MS = 30 * 60 * 1000; // 30 menit
const EPISODE_TTL_MS = 10 * 60 * 1000; // 10 menit
const CATALOG_TIMEOUT_MS = 20_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const PAGE_SIZE = 24;

interface WebtoonTitle {
  titleNo: number;
  title: string;
  genreCode: string;
  genreLabel: string;
  author: string;
  synopsis: string;
  thumbnail: string;
  poster: string;
  readCount: number;
  favoriteCount: number;
  starScore: number;
  episodeCount: number;
  latestEpisodeAt?: number;
  status: string;
}

let catalogCache: { fetchedAt: number; items: WebtoonTitle[] } | null = null;
let catalogInFlight: Promise<WebtoonTitle[]> | null = null;

const episodeCache = new Map<
  string,
  { fetchedAt: number; episodes: EpisodeInfo[] }
>();
const episodeInFlight = new Map<string, Promise<EpisodeInfo[]>>();

interface EpisodeInfo {
  episodeNo: number;
  title: string;
  releasedAt?: number;
  thumbnail: string;
}

// ============================================================
// GENRE
// ============================================================
const GENRE_LABELS: Record<string, string> = {
  ACTION: 'Aksi',
  COMEDY: 'Komedi',
  DRAMA: 'Drama',
  FANTASY: 'Fantasi',
  HORROR: 'Horor',
  LOCAL: 'Lokal',
  ROMANCE: 'Romantis',
  ROMANTIC_FANTASY: 'Kerajaan',
  SLICE_OF_LIFE: 'Slice of Life',
  THRILLER: 'Thriller',
  WEB_NOVEL: 'Webnovel',
};

// Alias slug dari halaman /genre (Indonesia) + variasi penulisan.
const GENRE_ALIASES: Record<string, string> = {
  aksi: 'ACTION',
  action: 'ACTION',
  komedi: 'COMEDY',
  comedy: 'COMEDY',
  drama: 'DRAMA',
  fantasi: 'FANTASY',
  fantasy: 'FANTASY',
  horor: 'HORROR',
  horror: 'HORROR',
  thriller: 'THRILLER',
  romantis: 'ROMANCE',
  romance: 'ROMANCE',
  kerajaan: 'ROMANTIC_FANTASY',
  'romantic-fantasy': 'ROMANTIC_FANTASY',
  romantic_fantasy: 'ROMANTIC_FANTASY',
  'slice-of-life': 'SLICE_OF_LIFE',
  slice_of_life: 'SLICE_OF_LIFE',
  'school-life': 'SLICE_OF_LIFE',
  lokal: 'LOCAL',
  local: 'LOCAL',
  webnovel: 'WEB_NOVEL',
  'web-novel': 'WEB_NOVEL',
  web_novel: 'WEB_NOVEL',
  // Genre lain yang ada di /genre Komiku, dipetakan ke genre terdekat.
  petualangan: 'ACTION',
  adventure: 'ACTION',
  misteri: 'THRILLER',
  mystery: 'THRILLER',
  psikologis: 'THRILLER',
  psychological: 'THRILLER',
  supernatural: 'FANTASY',
  sihir: 'FANTASY',
  magic: 'FANTASY',
};

function genreLabel(code: string): string {
  return GENRE_LABELS[code] || code.replace(/_/g, ' ').toLowerCase();
}

function genreSlug(code: string): string {
  return code.toLowerCase();
}

function resolveGenreCode(input: string): string | undefined {
  if (!input) return undefined;
  const raw = input.trim().toLowerCase();
  const upper = raw.replace(/-/g, '_').toUpperCase();
  if (GENRE_LABELS[upper]) return upper;
  return GENRE_ALIASES[raw];
}

// ============================================================
// SIGNING + REQUEST
// ============================================================
function signUrl(fullUrl: string): string {
  const msgpad = String(Date.now());
  const prefix = fullUrl.slice(0, 255);
  const hmac = createHmac('sha1', HMAC_KEY)
    .update(prefix + msgpad)
    .digest('base64');
  const md = encodeURIComponent(hmac);
  const sep = fullUrl.includes('?') ? '&' : '?';
  return `${fullUrl}${sep}msgpad=${msgpad}&md=${md}`;
}

interface ApiEnvelope<T> {
  message?: {
    result?: T;
    code?: number;
    message?: string;
  };
}

async function request<T>(
  path: string,
  params: Record<string, string> = {},
  options: { timeoutMs?: number } = {}
): Promise<T> {
  const query = new URLSearchParams({
    platform: 'APP_ANDROID',
    language: 'id',
    locale: 'id',
    serviceZone: 'GLOBAL',
    v: '1',
    ...params,
  });

  const url = signUrl(`${API_BASE}/${path}?${query.toString()}`);
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Platform: 'APP_ANDROID',
        Language: 'INDONESIAN',
      },
      signal: controller.signal,
    });

    const text = await res.text();

    let json: ApiEnvelope<T>;
    try {
      json = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      throw new Error(`[webtoon] respons bukan JSON (${res.status})`);
    }

    if (!res.ok) {
      const msg = json?.message?.message || `HTTP ${res.status}`;
      throw new Error(`[webtoon] ${path}: ${msg}`);
    }

    const result = json?.message?.result;
    if (!result) {
      throw new Error(
        `[webtoon] ${path}: ${json?.message?.message || 'result kosong'}`
      );
    }

    return result;
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================
// KATALOG
// ============================================================
interface RawTitle {
  titleNo?: number;
  title?: string;
  representGenre?: string;
  synopsis?: string;
  thumbnail?: string;
  thumbnailMobile?: string;
  posterThumbnail?: string;
  readCount?: number;
  favoriteCount?: number;
  starScoreAverage?: number;
  lastEpisodeRegisterYmdt?: number;
  totalServiceEpisodeCount?: number;
  restTerminationStatus?: string;
  writingAuthorName?: string;
  titleAuthorList?: { authorName?: string }[];
}

interface RawEpisode {
  episodeNo?: number;
  episodeTitle?: string;
  registerYmdt?: number;
  thumbnailImageUrl?: string;
}

interface RawImageInfo {
  sortOrder?: number;
  url?: string;
  width?: number;
  height?: number;
}

interface RawDetail {
  titleNo?: number;
  title?: string;
  synopsis?: string;
  representGenre?: { code?: string; displayName?: string };
  posterThumbnailUrl?: string;
  restTerminationStatus?: string;
  authorList?: { authorName?: string }[];
}

function imageUrl(path?: string): string {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return `${IMG_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

function normalizeTitle(raw: RawTitle): WebtoonTitle {
  const code = raw.representGenre || '';
  return {
    titleNo: raw.titleNo ?? 0,
    title: raw.title || '',
    genreCode: code,
    genreLabel: genreLabel(code),
    author:
      raw.titleAuthorList?.[0]?.authorName || raw.writingAuthorName || '',
    synopsis: raw.synopsis || '',
    thumbnail: imageUrl(raw.thumbnailMobile || raw.thumbnail),
    poster: imageUrl(raw.posterThumbnail || raw.thumbnail),
    readCount: raw.readCount ?? 0,
    favoriteCount: raw.favoriteCount ?? 0,
    starScore: raw.starScoreAverage ?? 0,
    episodeCount: raw.totalServiceEpisodeCount ?? 0,
    latestEpisodeAt: raw.lastEpisodeRegisterYmdt,
    status: raw.restTerminationStatus || 'SERIES',
  };
}

async function loadCatalog(): Promise<WebtoonTitle[]> {
  const result = await request<{
    titleList?: { titles?: RawTitle[] };
  }>(
    'titleList.json',
    { v: '3', weekday: 'MON' },
    { timeoutMs: CATALOG_TIMEOUT_MS }
  );

  const titles = result?.titleList?.titles || [];
  return titles
    .map(normalizeTitle)
    .filter((item) => item.titleNo > 0 && item.title);
}

/** Katalog lengkap (cache 30 menit, anti request ganda). */
async function getCatalog(): Promise<WebtoonTitle[]> {
  if (catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    return catalogCache.items;
  }

  if (!catalogInFlight) {
    catalogInFlight = loadCatalog()
      .then((items) => {
        if (items.length > 0) {
          catalogCache = { fetchedAt: Date.now(), items };
          return items;
        }
        return catalogCache?.items ?? items;
      })
      .catch((err) => {
        fetchWarn(
          '[webtoon] gagal memuat katalog:',
          err instanceof Error ? err.message : err
        );
        return catalogCache?.items ?? [];
      })
      .finally(() => {
        catalogInFlight = null;
      });
  }

  return catalogInFlight;
}

// ============================================================
// MAPPING
// ============================================================
function toCard(item: WebtoonTitle): ComicCard {
  return {
    title: item.title,
    slug: String(item.titleNo),
    url: `${SITE_URL}/webtoon/${item.titleNo}`,
    thumbnail: item.thumbnail || item.poster,
    genre: item.genreLabel,
    total_chapters: item.episodeCount
      ? `${item.episodeCount} episode`
      : '',
    meta: item.author,
    type: 'webtoon',
    latest_chapter_time: item.latestEpisodeAt,
    latest_chapter_precision: 'datetime',
  };
}

function paginate<T>(items: T[], page: number, size = PAGE_SIZE): T[] {
  const start = (Math.max(1, page) - 1) * size;
  return items.slice(start, start + size);
}

function formatShortDate(timestamp?: number): string | undefined {
  if (!timestamp) return undefined;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

// ============================================================
// EPISODE
// ============================================================
async function loadEpisodes(titleNo: string): Promise<EpisodeInfo[]> {
  const collected: EpisodeInfo[] = [];

  // episodeList memakai startIndex (1-based) + pageSize.
  for (let startIndex = 1; startIndex <= 6000; startIndex += 100) {
    const result = await request<{
      episodeList?: { episode?: RawEpisode[] };
    }>('episodeList', {
      titleNo,
      startIndex: String(startIndex),
      pageSize: '100',
    });

    const rows = result?.episodeList?.episode || [];
    if (!rows.length) break;

    collected.push(
      ...rows.map((row) => ({
        episodeNo: row.episodeNo ?? 0,
        title: row.episodeTitle || `Episode ${row.episodeNo ?? ''}`.trim(),
        releasedAt: row.registerYmdt,
        thumbnail: imageUrl(row.thumbnailImageUrl),
      }))
    );

    if (rows.length < 100) break;
  }

  return collected
    .filter((row) => row.episodeNo > 0)
    .sort((a, b) => b.episodeNo - a.episodeNo);
}

/** Daftar episode (terbaru dulu), cache 10 menit per judul. */
async function getEpisodes(titleNo: string): Promise<EpisodeInfo[]> {
  const cached = episodeCache.get(titleNo);
  if (cached && Date.now() - cached.fetchedAt < EPISODE_TTL_MS) {
    return cached.episodes;
  }

  const inFlight = episodeInFlight.get(titleNo);
  if (inFlight) return inFlight;

  const promise = loadEpisodes(titleNo)
    .then((episodes) => {
      if (episodes.length > 0) {
        episodeCache.set(titleNo, { fetchedAt: Date.now(), episodes });
        // Batasi ukuran cache biar memori nggak tumbuh terus.
        if (episodeCache.size > 150) {
          const oldest = episodeCache.keys().next().value;
          if (oldest !== undefined) episodeCache.delete(oldest);
        }
      }
      return episodes;
    })
    .finally(() => {
      episodeInFlight.delete(titleNo);
    });

  episodeInFlight.set(titleNo, promise);
  return promise;
}

// ============================================================
// FUNGSI SUMBER
// ============================================================
async function getHome(): Promise<HomeResult> {
  const catalog = await getCatalog();

  const latest = [...catalog]
    .filter((item) => item.latestEpisodeAt)
    .sort((a, b) => (b.latestEpisodeAt || 0) - (a.latestEpisodeAt || 0))
    .slice(0, 20);

  const popular = [...catalog]
    .sort((a, b) => b.readCount - a.readCount)
    .slice(0, 20);

  return {
    total: catalog.length,
    latest: latest.map(toCard),
    popular: popular.map(toCard),
    items: [...latest, ...popular].map(toCard),
  };
}

async function getLatest(page = 1): Promise<ListResult> {
  const catalog = await getCatalog();
  const sorted = [...catalog]
    .filter((item) => item.latestEpisodeAt)
    .sort((a, b) => (b.latestEpisodeAt || 0) - (a.latestEpisodeAt || 0));

  return {
    page: Number(page),
    total: sorted.length,
    items: paginate(sorted, page).map(toCard),
  };
}

async function getPopular(options: { page?: number } = {}): Promise<ListResult> {
  const page = options.page || 1;
  const catalog = await getCatalog();
  const sorted = [...catalog].sort((a, b) => b.readCount - a.readCount);

  return {
    page: Number(page),
    total: sorted.length,
    items: paginate(sorted, page).map(toCard),
  };
}

async function search(
  keyword: string,
  options: { page?: number } = {}
): Promise<SearchResult> {
  const clean = keyword.trim();
  if (!clean) throw new Error('Valid search keyword string is required');

  const page = Math.max(1, Number(options.page) || 1);
  const startIndex = (page - 1) * PAGE_SIZE + 1;

  const result = await request<{
    webtoonSearch?: {
      titleList?: {
        titleNo?: number;
        thumbnailUrl?: string;
        readCount?: number;
      }[];
    };
  }>('searchWebtoonV1', {
    query: clean,
    startIndex: String(startIndex),
    pageSize: String(PAGE_SIZE),
  });

  const rows = result?.webtoonSearch?.titleList || [];
  const catalog = await getCatalog();
  const byNo = new Map(catalog.map((item) => [item.titleNo, item]));

  const results: ComicCard[] = rows.map((row) => {
    const titleNo = row.titleNo ?? 0;
    const known = byNo.get(titleNo);

    if (known) return toCard(known);

    // Judul yang belum ada di katalog (mis. baru rilis) → kartu minimal.
    return {
      title: `Webtoon #${titleNo}`,
      slug: String(titleNo),
      url: `${SITE_URL}/webtoon/${titleNo}`,
      thumbnail: imageUrl(row.thumbnailUrl),
      genre: '',
      total_chapters: '',
      meta: '',
      type: 'webtoon',
      latest_chapter_precision: 'datetime',
    };
  });

  return {
    keyword: clean,
    page,
    total: results.length,
    results,
  };
}

async function getByType(
  type: string,
  options: { page?: number } = {}
): Promise<TypeResult> {
  const page = options.page || 1;
  const cleanType = String(type).toLowerCase();

  // Webtoon tidak punya pembagian manga/manhwa/manhua.
  // "manhwa" = seluruh katalog; tipe lain sengaja kosong biar jujur.
  if (cleanType !== 'manhwa') {
    return { type: cleanType, page: Number(page), total: 0, items: [] };
  }

  const catalog = await getCatalog();
  const sorted = [...catalog].sort(
    (a, b) => (b.latestEpisodeAt || 0) - (a.latestEpisodeAt || 0)
  );

  return {
    type: cleanType,
    page: Number(page),
    total: sorted.length,
    items: paginate(sorted, page).map(toCard),
  };
}

async function getByGenre(
  genre: string,
  options: { page?: number } = {}
): Promise<GenreResult> {
  const page = options.page || 1;
  const code = resolveGenreCode(genre);

  if (!code) {
    return { genre, page: Number(page), total: 0, items: [] };
  }

  const catalog = await getCatalog();
  const filtered = catalog
    .filter((item) => item.genreCode === code)
    .sort((a, b) => b.readCount - a.readCount);

  return {
    genre,
    page: Number(page),
    total: filtered.length,
    items: paginate(filtered, page).map(toCard),
  };
}

async function getDetail(slug: string): Promise<ComicDetail> {
  const titleNo = extractTitleNo(slug);
  if (!titleNo) throw new Error('Valid manga slug or URL is required');

  const [detail, episodes] = await Promise.all([
    request<{ title?: RawDetail }>('titleHomeMainV3', {
      titleNo,
    }).then((res) => res?.title || {}),
    getEpisodes(titleNo),
  ]);

  const code = detail.representGenre?.code || '';
  const genreName = detail.representGenre?.displayName || genreLabel(code);

  const genres: Genre[] = code
    ? [
        {
          name: genreName,
          slug: genreSlug(code),
          url: `/genre/${genreSlug(code)}`,
        },
      ]
    : [];

  const chapters = episodes.map((episode) => ({
    title: episode.title,
    slug: `${titleNo}_${episode.episodeNo}`,
    url: `${SITE_URL}/webtoon/${titleNo}/episode-${episode.episodeNo}`,
    date: formatShortDate(episode.releasedAt),
  }));

  const authors = (detail.authorList || [])
    .map((author) => author.authorName)
    .filter(Boolean);

  return {
    title: detail.title || `Webtoon #${titleNo}`,
    slug: titleNo,
    url: `${SITE_URL}/webtoon/${titleNo}`,
    thumbnail: imageUrl(detail.posterThumbnailUrl),
    type: 'Webtoon',
    status:
      detail.restTerminationStatus === 'FINISHED'
        ? 'Completed'
        : 'Ongoing',
    genres,
    synopsis: detail.synopsis || '',
    first_chapter: chapters.length ? chapters[chapters.length - 1] : null,
    latest_chapter: chapters.length ? chapters[0] : null,
    total_chapters: chapters.length,
    chapters,
    last_updated: episodes[0]?.releasedAt,
    last_updated_precision: 'datetime',
    chapter_unit: 'episode',
  };
}

async function getChapter(slug: string): Promise<ChapterResult> {
  const parsed = parseChapterSlug(slug);
  if (!parsed) throw new Error('Valid chapter slug or URL is required');

  const { titleNo, episodeNo } = parsed;

  const [episodes, imageResult] = await Promise.all([
    getEpisodes(titleNo),
    request<{
      downloadImageList?: {
        episodeList?: {
          episodeNo?: number;
          episodeTitle?: string;
          imageInfo?: RawImageInfo[];
        }[];
      };
    }>(
      'downloadImageList.json',
      { titleNo, episodeNoList: episodeNo },
      { timeoutMs: 20_000 }
    ),
  ]);

  const index = episodes.findIndex(
    (episode) => String(episode.episodeNo) === episodeNo
  );

  // episodes urut terbaru → terbaru; prev = index+1, next = index-1.
  const prev = index >= 0 ? episodes[index + 1] : undefined;
  const next = index > 0 ? episodes[index - 1] : undefined;

  const imageItems = imageResult?.downloadImageList?.episodeList?.[0]?.imageInfo || [];
  const images = imageItems
    .slice()
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((item) => imageUrl(item.url))
    .filter(Boolean);

  const current = episodes.find(
    (episode) => String(episode.episodeNo) === episodeNo
  );

  return {
    title: current?.title || `Episode ${episodeNo}`,
    slug: `${titleNo}_${episodeNo}`,
    url: `${SITE_URL}/webtoon/${titleNo}/episode-${episodeNo}`,
    manga_url: `/komik/${titleNo}`,
    prev_chapter_url: prev ? `/baca/${titleNo}_${prev.episodeNo}` : null,
    next_chapter_url: next ? `/baca/${titleNo}_${next.episodeNo}` : null,
    total_images: images.length,
    images,
  };
}

async function getRandom(options: { detail?: boolean } = {}) {
  const catalog = await getCatalog();
  if (!catalog.length) throw new Error('No comics available to pick from');

  const random = catalog[Math.floor(Math.random() * catalog.length)];
  if (options.detail === false) return toCard(random);
  return getDetail(String(random.titleNo));
}

// ============================================================
// SLUG HELPERS
// ============================================================
/** "11714" / "webtoon:11714" / URL → "11714" */
function extractTitleNo(input: string): string {
  const clean = decodeURIComponent(String(input || '')).trim();
  const match = clean.match(/(\d{1,12})/);
  return match ? match[1] : '';
}

/** "11714_2" / "webtoon:11714_2" → { titleNo, episodeNo } */
function parseChapterSlug(
  input: string
): { titleNo: string; episodeNo: string } | null {
  const clean = decodeURIComponent(String(input || ''))
    .replace(/^webtoon:/i, '')
    .trim();

  const match = clean.match(/^(\d{1,12})[_:-](\d{1,6})$/);
  if (match) return { titleNo: match[1], episodeNo: match[2] };

  const numbers = clean.match(/\d+/g);
  if (numbers && numbers.length >= 2) {
    return { titleNo: numbers[0], episodeNo: numbers[1] };
  }

  return null;
}

// ============================================================
// EXPORT
// ============================================================
export const webtoonSource: Source = {
  id: 'webtoon',
  name: 'Webtoon',
  baseUrl: 'https://www.webtoons.com',
  getHome,
  getLatest,
  getPopular,
  search,
  getByType,
  getByGenre,
  getDetail,
  getChapter,
  getRandom,
};

export default webtoonSource;
