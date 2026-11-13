// CLIENT-ONLY: buat baca/set cookie dari browser.
import type { SourceId } from '@/lib/sources/types';

const COOKIE_NAME = 'kuroneko-source';
const DEFAULT_SOURCE: SourceId = 'komiku';
const VALID_SOURCES: SourceId[] = ['komiku', 'shinigami', 'webtoon', 'manhwadesu'];

// Server yang tampil di menu picker (server hidden tidak ditampilkan).
export const PUBLIC_SOURCES: SourceId[] = ['komiku', 'shinigami', 'webtoon'];

export function getSourceClient(): SourceId {
  if (typeof document === 'undefined') return DEFAULT_SOURCE;
  const match = document.cookie.match(/kuroneko-source=([^;]+)/);
  const value = match?.[1];
  if (value && (VALID_SOURCES as string[]).includes(value)) {
    return value as SourceId;
  }
  return DEFAULT_SOURCE;
}

export function setSourceClient(source: SourceId): void {
  if (typeof document === 'undefined') return;
  const maxAge = 365 * 24 * 60 * 60; // 1 tahun
  document.cookie = `kuroneko-source=${source}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export const SOURCE_INFO: Record<SourceId, { name: string; short: string }> = {
  komiku: { name: 'Server 1 — Komiku', short: 'Server 1' },
  shinigami: { name: 'Server 2 — Shinigami', short: 'Server 2' },
  webtoon: { name: 'Server 3 — Webtoon', short: 'Server 3' },
  manhwadesu: { name: 'Server Hidden — Manhwadesu 🔒', short: 'Hidden' },
};

export { COOKIE_NAME, DEFAULT_SOURCE, VALID_SOURCES };
