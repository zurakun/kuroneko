import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { ComicGrid } from '@/components/comic-grid';
import { HomeHistorySection } from '@/components/home-history-section';
import { PopularHero, type HeroItem } from '@/components/popular-hero';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { getSource } from '@/lib/sources';
import type { SourceId } from '@/lib/sources/types';
import { slugWithSource } from '@/lib/sources/utils';

export const maxDuration = 60;

export default async function HomePage() {
  const sourceId = await getSourceFromCookie();
  const history = <HomeHistorySection sourceId={sourceId} />;

  return (
    <main className="container-page py-6 md:py-12">
      <Suspense fallback={<HomeSkeleton history={history} />}>
        <HomeContent sourceId={sourceId} history={history} />
      </Suspense>
    </main>
  );
}

async function HomeContent({
  sourceId,
  history,
}: {
  sourceId: SourceId;
  history: ReactNode;
}) {
  const source = getSource(sourceId);

  let latest: any[] = [];
  let popular: any[] = [];

  try {
    const data = await source.getHome();
    latest = data.latest ?? [];
    popular = data.popular ?? [];
  } catch (err) {
    console.error('[home] gagal memuat sumber', sourceId, err);
    return (
      <>
        {history}
        <div className="empty-state">
          Server lagi sibuk. Coba lagi bentar.
        </div>
      </>
    );
  }

  if (latest.length === 0 && popular.length === 0) {
    return (
      <>
        {history}
        <div className="empty-state">
          Belum ada data dari server ini. Coba server lain, atau kembali lagi
          nanti.
        </div>
      </>
    );
  }

  // Peringkat 1-3 dari daftar populer untuk banner di atas.
  const heroItems: HeroItem[] = popular.slice(0, 3).map((comic) => ({
    href: `/komik/${encodeURIComponent(slugWithSource(sourceId, comic.slug))}`,
    title: comic.title,
    cover: comic.thumbnail
      ? `/api/image-proxy?url=${encodeURIComponent(comic.thumbnail)}`
      : '',
    label: comic.genre || comic.type || '',
    meta: comic.total_chapters || '',
  }));

  return (
    <>
      <PopularHero items={heroItems} />

      {history}

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">Baru masuk</h2>
          <Link href="/latest" className="section-header-link">
            Lainnya
            <span className="arrow" aria-hidden="true">→</span>
          </Link>
        </div>
        <ComicGrid comics={latest} priorityCount={4} keyPrefix="latest-" />
      </section>

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">Sering dibaca</h2>
          <Link href="/popular" className="section-header-link">
            Lainnya
            <span className="arrow" aria-hidden="true">→</span>
          </Link>
        </div>
        <ComicGrid comics={popular} keyPrefix="popular-" />
      </section>
    </>
  );
}

function HomeSkeleton({ history }: { history: ReactNode }) {
  return (
    <>
      <div className="hero">
        <div className="hero-skeleton skeleton" />
      </div>

      {history}

      {[1, 2].map((section) => (
        <section key={section} className="section">
          <div className="section-header">
            <div className="skeleton" style={{ height: '1.75rem', width: '8rem' }} />
            <div className="skeleton" style={{ height: '1rem', width: '5rem' }} />
          </div>
          <div className="comic-grid">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="comic-card">
                <div className="comic-card-cover skeleton" />
                <div className="skeleton" style={{ height: '1rem', width: '80%' }} />
                <div className="skeleton" style={{ height: '0.75rem', width: '50%' }} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}