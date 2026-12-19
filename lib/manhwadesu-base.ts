// ============================================================
// BASE URL SUMBER MANHWADESU
// ------------------------------------------------------------
// MANHWADESU_BASE_URL harus berisi DOMAIN SITUS KOMIK upstream
// (contoh: https://manhwadesu.wiki), BUKAN URL aplikasi Kuroneko.
//
// Kalau nilainya kosong / lokal / mengarah ke aplikasi sendiri,
// kita jatuh ke default supaya scraper tidak memanggil dirinya
// sendiri (bisa bikin loop request tanpa henti).
// ============================================================
export const DEFAULT_MANHWADESU_BASE = 'https://manhwadesu.email';

// Domain lama yang sudah dialihkan permanen (301) ke domain baru.
const LEGACY_BASE_HOSTS: Record<string, string> = {
  'manhwadesu.rest': 'https://manhwadesu.email',
};

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();

  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1' || host === '[::1]') return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = ipv4.slice(1).map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }

  return false;
}

/** Host aplikasi sendiri (domain publik / deployment Vercel). */
function isOwnAppHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'vercel.app' || host.endsWith('.vercel.app')) return true;
  if (host.endsWith('.vercel.sh')) return true;

  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(
        /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`
      );
      const own = url.hostname.toLowerCase().replace(/^www\./, '');
      if (host === own) return true;
    } catch {
      // abaikan env yang bukan URL
    }
  }

  return false;
}

export function getManhwadesuBaseUrl(): string {
  const raw = (process.env.MANHWADESU_BASE_URL || '').trim();
  if (!raw) return DEFAULT_MANHWADESU_BASE;

  try {
    const url = new URL(raw);

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      console.warn(
        '[manhwadesu] MANHWADESU_BASE_URL bukan http/https — pakai default.'
      );
      return DEFAULT_MANHWADESU_BASE;
    }

    if (isPrivateHost(url.hostname) || isOwnAppHost(url.hostname)) {
      console.warn(
        '[manhwadesu] MANHWADESU_BASE_URL mengarah ke host lokal/aplikasi sendiri — ' +
          'pakai default. Isi dengan domain situs komik upstream, bukan URL aplikasi.'
      );
      return DEFAULT_MANHWADESU_BASE;
    }

    const legacy = LEGACY_BASE_HOSTS[url.hostname.toLowerCase()];
    if (legacy) return legacy;

    // Buang query/hash/path: scraper butuh origin murni.
    return url.origin;
  } catch {
    console.warn('[manhwadesu] MANHWADESU_BASE_URL tidak valid — pakai default.');
    return DEFAULT_MANHWADESU_BASE;
  }
}
