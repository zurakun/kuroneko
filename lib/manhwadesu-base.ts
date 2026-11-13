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
export const DEFAULT_MANHWADESU_BASE = 'https://manhwadesu.rest';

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

    if (isPrivateHost(url.hostname)) {
      console.warn(
        '[manhwadesu] MANHWADESU_BASE_URL mengarah ke host lokal/privat — ' +
          'pakai default. Isi dengan domain situs komik upstream, bukan URL aplikasi.'
      );
      return DEFAULT_MANHWADESU_BASE;
    }

    // Buang query/hash/path: scraper butuh origin murni.
    return url.origin;
  } catch {
    console.warn('[manhwadesu] MANHWADESU_BASE_URL tidak valid — pakai default.');
    return DEFAULT_MANHWADESU_BASE;
  }
}
