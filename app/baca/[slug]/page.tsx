import { Suspense, cache } from 'react';
import { notFound } from 'next/navigation';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { getSource } from '@/lib/sources';
import { parseSlugWithFallback } from '@/lib/sources/utils';
import { hasHiddenAccess } from '@/lib/hidden-access';
import { Reader } from '@/components/reader';
import type { SourceId } from '@/lib/sources/types';
import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const maxDuration = 60;

// Satu kali scrape per request (metadata + konten berbagi hasil yang sama).
const loadChapter = cache(async (sourceId: SourceId, slug: string) => {
  const source = getSource(sourceId);
  try {
    return await source.getChapter(slug);
  } catch (err) {
    // Sumber kadang timeout sesaat — coba sekali lagi sebelum 404.
    await new Promise((resolve) => setTimeout(resolve, sourceId === 'manhwadesu' ? 700 : 400));
    try {
      return await source.getChapter(slug);
    } catch {
      throw err;
    }
  }
});

/** Prefix pada URL menang; kalau tidak ada, pakai sumber dari cookie. */
async function resolveTarget(rawSlug: string): Promise<{ sourceId: SourceId; slug: string }> {
  const cookieSource = await getSourceFromCookie();
  const { source, slug } = parseSlugWithFallback(rawSlug, cookieSource);

  if (source === 'manhwadesu' && !(await hasHiddenAccess())) {
    notFound();
  }

  return { sourceId: source, slug };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  try {
    const { sourceId, slug } = await resolveTarget(rawSlug);
    const chapter = await loadChapter(sourceId, slug);
    return { title: chapter.title || 'Baca chapter' };
  } catch {
    return { title: 'Chapter tidak ditemukan' };
  }
}

export default function BacaPage({ params }: PageProps) {
  return (
    <Suspense fallback={<ReaderSkeleton />}>
      <ReaderContent params={params} />
    </Suspense>
  );
}

async function ReaderContent({ params }: PageProps) {
  const { slug: rawSlug } = await params;
  const { sourceId, slug } = await resolveTarget(rawSlug);

  let chapter;
  try {
    chapter = await loadChapter(sourceId, slug);
  } catch (err) {
    console.error('[baca] gagal load chapter', { sourceId, slug, err });
    notFound();
  }

  if (!chapter.images.length) {
    return (
      <main className="container-page py-20 text-center">
        <p className="empty-state">
          Gambar chapter ini nggak bisa dimuat.
        </p>
      </main>
    );
  }

  return <Reader chapter={chapter} sourceId={sourceId} />;
}

function ReaderSkeleton() {
  return (
    <div className="reader-skeleton">
      <div className="skeleton" style={{ height: '3.5rem' }} />
      <div className="container-reader">
        <div
          className="skeleton"
          style={{ height: '80vh', marginBottom: '0.5rem' }}
        />
      </div>
    </div>
  );
}
