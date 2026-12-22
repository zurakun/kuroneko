import { NextResponse, type NextRequest } from 'next/server';
import { getManhwadesuBaseUrl } from '@/lib/manhwadesu-base';
import { upstreamFetch } from '@/lib/upstream-fetch';

export const maxDuration = 60;

const ALLOWED_HOSTS = new Set<string>([
  'static.anipop.xyz',
  'komiku.online',
  'img.komiku.online',
  'cdn.komiku.online',
  'komiku.org',
  'manga.googiane.com',
  'googiane.com',
  'manga.gogoanime.fit',
  'gogoanime.fit',
  'assets.shngm.id',
  'webtoon-phinf.pstatic.net',
  'i0.wp.com',
  'i1.wp.com',
  'i2.wp.com',
]);

const ALLOWED_SUFFIXES = [
  '.anipop.xyz',
  '.komiku.online',
  '.komiku.org',
  '.googiane.com',
  '.gogoanime.fit',
  '.shngm.id',
  '.shinigami.io',
  '.shinigami.mx',
  '.shinigami.asia',
  '.shinigami.gg',
  '.pstatic.net',
  '.wp.com',
];

// ============================================================
// SUMBER HIDDEN (Manhwadesu) — domainnya bisa berubah
// ============================================================
const HIDDEN_BASE = getManhwadesuBaseUrl();
let HIDDEN_HOST = '';
let HIDDEN_SUFFIX = '';

try {
  HIDDEN_HOST = new URL(HIDDEN_BASE).hostname.toLowerCase();
  const parts = HIDDEN_HOST.split('.');
  HIDDEN_SUFFIX = parts.length >= 2 ? `.${parts.slice(-2).join('.')}` : '';
} catch {
  HIDDEN_HOST = '';
}

// CDN/gambar yang dipakai sumber hidden (termasuk cadangan yang dikenal).
for (const host of [
  HIDDEN_HOST,
  'manhwadesu.email',
  'manhwadesu.rest',
  'manhwadesu.wiki',
  'manhwadesu.com',
  'gilakomik.id',
  'cdn.gilakomik.id',
  'mangapoi.asia',
].filter(Boolean)) {
  ALLOWED_HOSTS.add(host as string);
}

for (const suffix of [HIDDEN_SUFFIX, '.manhwadesu.email', '.manhwadesu.rest', '.manhwadesu.wiki', '.gilakomik.id'].filter(Boolean)) {
  if (!ALLOWED_SUFFIXES.includes(suffix)) ALLOWED_SUFFIXES.push(suffix);
}

function isAllowedHost(hostname: string): boolean {
  const clean = hostname.toLowerCase();
  if (ALLOWED_HOSTS.has(clean)) return true;
  return ALLOWED_SUFFIXES.some((suffix) => clean.endsWith(suffix));
}

function isPrivateHostname(hostname: string): boolean {
  const clean = hostname.toLowerCase();
  if (clean === 'localhost' || clean.endsWith('.localhost')) return true;
  const ipv4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 127 || a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 0) return true;
  }
  if (clean === '::1' || clean === '[::1]') return true;
  return false;
}

// Referer per host
function getRefererFor(hostname: string): string {
  const clean = hostname.toLowerCase();
  if (clean.endsWith('.shngm.id') || clean.includes('shinigami.'))
    return `${(process.env.SHINIGAMI_SITE_URL || 'https://s1.shinigami.mx').replace(/\/+$/, '')}/`;
  if (clean.endsWith('.pstatic.net')) return 'https://www.webtoons.com/';
  if (clean.endsWith('.wp.com')) {
    return HIDDEN_BASE.endsWith('/') ? HIDDEN_BASE : `${HIDDEN_BASE}/`;
  }
  if (
    HIDDEN_HOST &&
    (clean === HIDDEN_HOST ||
      (HIDDEN_SUFFIX && clean.endsWith(HIDDEN_SUFFIX)) ||
      clean.endsWith('.gilakomik.id') ||
      clean.endsWith('.manhwadesu.wiki'))
  ) {
    return HIDDEN_BASE.endsWith('/') ? HIDDEN_BASE : `${HIDDEN_BASE}/`;
  }
  if (clean.endsWith('.anipop.xyz') || clean.endsWith('.gogoanime.fit') || clean.endsWith('.googiane.com') || clean.endsWith('.komiku.online') || clean.endsWith('.komiku.org')) {
    return 'https://komiku.online/';
  }
  return '';
}

interface ValidationResult {
  ok: boolean;
  error?: string;
  code?: string;
  parsed?: URL;
}

function validateUrl(raw: string): ValidationResult {
  if (!raw || typeof raw !== 'string') {
    return { ok: false, error: 'Missing "url" param', code: 'BAD_REQUEST' };
  }
  if (raw.length > 2048) {
    return { ok: false, error: 'URL terlalu panjang', code: 'BAD_REQUEST' };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'Invalid URL', code: 'BAD_REQUEST' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: `Protocol "${parsed.protocol}" nggak diizinkan`, code: 'FORBIDDEN_PROTOCOL' };
  }
  if (isPrivateHostname(parsed.hostname)) {
    return { ok: false, error: 'Host privat nggak diizinkan', code: 'FORBIDDEN_HOST' };
  }
  if (!isAllowedHost(parsed.hostname)) {
    return { ok: false, error: `Host "${parsed.hostname}" nggak diizinkan`, code: 'FORBIDDEN_HOST' };
  }
  return { ok: true, parsed };
}

async function fetchWithRetry(url: string, referer: string, retries = 2, timeoutMs = 15000): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await upstreamFetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          ...(referer ? { Referer: referer } : {}),
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
          Connection: 'keep-alive',
        },
        signal: controller.signal,
        redirect: 'follow',
      });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function GET(request: NextRequest) {
  const urlParam = request.nextUrl.searchParams.get('url');
  const validation = validateUrl(urlParam ?? '');

  if (!validation.ok || !validation.parsed) {
    return NextResponse.json(
      { success: false, error: { message: validation.error || 'Invalid request', code: validation.code || 'BAD_REQUEST' } },
      { status: validation.code === 'FORBIDDEN_HOST' || validation.code === 'FORBIDDEN_PROTOCOL' ? 403 : 400 }
    );
  }

  const target = validation.parsed;
  const referer = getRefererFor(target.hostname);

  try {
    const res = await fetchWithRetry(target.toString(), referer, 2, 15000);

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: { message: `Upstream error (${res.status})`, code: 'UPSTREAM_ERROR' } },
        { status: 502 }
      );
    }

    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return NextResponse.json(
        { success: false, error: { message: 'Response bukan gambar', code: 'INVALID_CONTENT' } },
        { status: 502 }
      );
    }

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength > 10 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: { message: 'Gambar kegedean (>10MB)', code: 'TOO_LARGE' } },
        { status: 413 }
      );
    }

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, immutable',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[IMAGE-PROXY] Fetch failed for ${target.hostname}: ${message}`);
    return NextResponse.json(
      { success: false, error: { message: 'Proxy error: nggak bisa akses gambar dari server', code: 'PROXY_ERROR' } },
      { status: 502 }
    );
  }
}