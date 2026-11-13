// SERVER-ONLY: Jangan import di client component.
import 'server-only';
import { cookies } from 'next/headers';
import type { SourceId } from '@/lib/sources/types';
import { hasHiddenAccess } from '@/lib/hidden-access';

const COOKIE_NAME = 'kuroneko-source';
const DEFAULT_SOURCE: SourceId = 'komiku';
// Sumber yang boleh dipilih bebas (hidden tidak termasuk).
const VALID_SOURCES: SourceId[] = ['komiku', 'shinigami', 'webtoon'];
const HIDDEN_SOURCE: SourceId = 'manhwadesu';

export async function getSourceFromCookie(): Promise<SourceId> {
  try {
    const cookieStore = await cookies();
    const value = cookieStore.get(COOKIE_NAME)?.value;

    // Server hidden hanya aktif kalau token login masih valid.
    if (value === HIDDEN_SOURCE) {
      return (await hasHiddenAccess()) ? HIDDEN_SOURCE : DEFAULT_SOURCE;
    }

    if (value && (VALID_SOURCES as string[]).includes(value)) {
      return value as SourceId;
    }
  } catch {
    // cookies() cuma bisa di server component
  }
  return DEFAULT_SOURCE;
}

export const SOURCE_INFO: Record<SourceId, { name: string; short: string }> = {
  komiku: { name: 'Server 1 — Komiku', short: 'Server 1' },
  shinigami: { name: 'Server 2 — Shinigami', short: 'Server 2' },
  webtoon: { name: 'Server 3 — Webtoon', short: 'Server 3' },
  manhwadesu: { name: 'Server Hidden — Manhwadesu 🔒', short: 'Hidden' },
};

export { COOKIE_NAME, DEFAULT_SOURCE, VALID_SOURCES, HIDDEN_SOURCE };
