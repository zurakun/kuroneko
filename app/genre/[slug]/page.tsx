import { Suspense } from 'react';
import { ComicGrid } from '@/components/comic-grid';
import { Pagination } from '@/components/pagination';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { getSource } from '@/lib/sources';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}

export const maxDuration = 60;

const GENRE_LABELS: Record<string, string> = {
  aksi: 'Aksi', action: 'Action',
  komedi: 'Komedi', comedy: 'Comedy',
  romantis: 'Romantis', romance: 'Romance',
  drama: 'Drama', shounen: 'Shounen',
  petualangan: 'Petualangan', adventure: 'Adventure',
  'school-life': 'School Life',
  'slice-of-life': 'Slice of Life',
  seinen: 'Seinen', supernatural: 'Supernatural',
  'bela-diri': 'Bela Diri', 'martial-arts': 'Martial Arts',
  ecchi: 'Ecchi', harem: 'Harem', shoujo: 'Shoujo', josei: 'Josei',
  misteri: 'Misteri', mystery: 'Mystery',
  sejarah: 'Sejarah', historical: 'Historical',
  ngewe: 'Ngewe', sihir: 'Sihir', magic: 'Magic',
  'fiksi-ilmiah': 'Fiksi Ilmiah', 'sci-fi': 'Sci-Fi',
  psikologis: 'Psikologis', psychological: 'Psychological',
  horor: 'Horor', horror: 'Horror',
  reinkarnasi: 'Reinkarnasi', reincarnation: 'Reincarnation',
  dewasa: 'Dewasa', mature: 'Mature',
  tragedi: 'Tragedi', tragedy: 'Tragedy',
  fantasy: 'Fantasy', thriller: 'Thriller',
  mecha: 'Mecha', sports: 'Sports',
};

function label(slug: string): string {
  return (
    GENRE_LABELS[slug.toLowerCase()] ||
    slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `Genre ${label(slug)}`,
    description: `Komik genre ${label(slug)} di Kuroneko.`,
  };
}

export default function GenrePage({ params, searchParams }: PageProps) {
  return (
    <main className="container-page py-8 md:py-12">
      <Suspense fallback={<GenreSkeleton />}>
        <GenreContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function GenreContent({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const page = Number(sp.page) || 1;

  let data;
  try {
    const sourceId = await getSourceFromCookie();
    const source = getSource(sourceId);
    data = await source.getByGenre(slug, { page });
  } catch (err) {
    console.error('[genre] gagal memuat sumber', slug, err);
    notFound();
  }

  const items = data.items ?? [];
  const hasNext = items.length >= 20;
  const hasPrev = page > 1;

  return (
    <>
      <header className="mb-10">
        <h1
          className="section-title"
          style={{ fontSize: 'var(--text-3xl)' }}
        >
          {label(slug)}
        </h1>
        <p
          className="text-[var(--muted)] mt-2"
          style={{ fontSize: 'var(--text-base)' }}
        >
          Komik genre {label(slug).toLowerCase()} di Kuroneko.
        </p>
      </header>

      {items.length === 0 ? (
        <div className="empty-state">
          Belum ada komik genre <strong>{label(slug)}</strong>.
          <br />
          Coba genre lain atau balik ke jelajah.
        </div>
      ) : (
        <>
          <ComicGrid comics={items} priorityCount={4} keyPrefix={`genre-${slug}-`} />
          <Pagination currentPage={page} hasNext={hasNext} hasPrev={hasPrev} />
        </>
      )}
    </>
  );
}

function GenreSkeleton() {
  return (
    <>
      <div className="skeleton" style={{ height: '2rem', width: '8rem' }} />
      <div
        className="skeleton"
        style={{ height: '1rem', width: '16rem', marginTop: '0.75rem' }}
      />
      <div className="comic-grid" style={{ marginTop: '2.5rem' }}>
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="comic-card">
            <div className="comic-card-cover skeleton" />
            <div className="skeleton" style={{ height: '1rem', width: '80%' }} />
            <div className="skeleton" style={{ height: '0.75rem', width: '50%' }} />
          </div>
        ))}
      </div>
    </>
  );
}
