import { BookmarkList } from '@/components/bookmark-list';
import { getSourceFromCookie } from '@/lib/source-cookie';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Bookmark',
  description: 'Komik yang kamu simpan.',
};

export default async function BookmarkPage() {
  const sourceId = await getSourceFromCookie();

  return (
    <main className="container-page py-8 md:py-12">
      <header className="mb-10">
        <h1
          className="section-title"
          style={{ fontSize: 'var(--text-3xl)' }}
        >
          Bookmark
        </h1>
        <p
          className="text-[var(--muted)] mt-2"
          style={{ fontSize: 'var(--text-base)' }}
        >
          Komik yang kamu simpan di server ini, tersimpan di browser.
        </p>
      </header>

      <BookmarkList sourceId={sourceId} />
    </main>
  );
}