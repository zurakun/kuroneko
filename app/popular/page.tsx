import { Suspense } from 'react';
import { PopularList } from '@/components/popular-list';
import { Pagination } from '@/components/pagination';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { getSource } from '@/lib/sources';
import type { SourceId } from '@/lib/sources/types';
import type { ListResult } from '@/types/komiku';
import type { Metadata } from 'next';

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export const maxDuration = 60;

export const metadata: Metadata = {
  title: 'Sering Dibaca',
  description: 'Komik paling populer di Kuroneko.',
};

export default function PopularPage({ searchParams }: PageProps) {
  return (
    <main className="container-page py-8 md:py-12 popular-page">
      <Suspense fallback={<ListSkeleton />}>
        <PopularContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function PopularContent({ searchParams }: PageProps) {
  const sp = await searchParams;
  const page = Number(sp.page) || 1;

  let data: ListResult;
  let sourceId: SourceId;
  try {
    sourceId = await getSourceFromCookie();
    const source = getSource(sourceId);
    data = await source.getPopular({ page });
  } catch (err) {
    console.error('[popular] gagal memuat sumber', err);
    return (
      <div className="empty-state">
        Server lagi sibuk. Coba lagi bentar.
      </div>
    );
  }

  const items = data.items ?? [];
  const hasNext = items.length >= 20;
  const hasPrev = page > 1;
  const startRank = (Math.max(1, page) - 1) * 20 + 1;

  return (
    <>
      <header className="popular-head">
        <div className="popular-head-text">
          <span className="popular-eyebrow">Peringkat</span>
          <h1 className="popular-title">Sering dibaca</h1>
          <p className="popular-desc">
            Komik yang paling banyak dibaca di Kuroneko, diurutkan dari yang
            paling populer.
          </p>
        </div>
        {items.length > 0 && (
          <span className="popular-count" aria-label="Informasi halaman">
            {items.length} judul · Halaman {page}
          </span>
        )}
      </header>

      {items.length === 0 ? (
        <div className="empty-state">
          Belum ada data. Coba bentar lagi.
        </div>
      ) : (
        <>
          <PopularList
            comics={items}
            sourceId={sourceId}
            startRank={startRank}
          />
          <Pagination currentPage={page} hasNext={hasNext} hasPrev={hasPrev} />
        </>
      )}
    </>
  );
}

function ListSkeleton() {
  return (
    <>
      <div className="popular-head">
        <div className="popular-head-text">
          <div
            className="skeleton"
            style={{ height: '0.75rem', width: '5.5rem', marginBottom: '0.625rem' }}
          />
          <div className="skeleton" style={{ height: '2.25rem', width: '13rem' }} />
          <div
            className="skeleton"
            style={{ height: '0.9rem', width: 'min(22rem, 80vw)', marginTop: '0.75rem' }}
          />
        </div>
      </div>
      <div className="rank-list">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rank-card rank-card-skeleton">
            <div className="skeleton" style={{ height: '1rem', width: '1.5rem' }} />
            <div className="rank-cover skeleton" />
            <div className="rank-info">
              <div className="skeleton" style={{ height: '0.95rem', width: '72%' }} />
              <div className="skeleton" style={{ height: '0.7rem', width: '42%' }} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
