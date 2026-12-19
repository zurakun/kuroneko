import { Suspense, cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { getSource } from '@/lib/sources';
import { parseSlugWithFallback, slugWithSource } from '@/lib/sources/utils';
import { hasHiddenAccess } from '@/lib/hidden-access';
import { ChapterAccordion } from '@/components/chapter-accordion';
import { ChapterTime } from '@/components/chapter-time';
import { BookmarkButton } from '@/components/bookmark-button';
import type { Metadata } from 'next';
import type { Genre } from '@/types/komiku';
import type { SourceId } from '@/lib/sources/types';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const maxDuration = 60;

// Satu kali scrape per request (metadata + konten berbagi hasil yang sama).
const loadDetail = cache(async (sourceId: SourceId, slug: string) => {
  const source = getSource(sourceId);
  try {
    return await source.getDetail(slug);
  } catch (err) {
    // Sumber kadang timeout sesaat — coba sekali lagi sebelum 404.
    await new Promise((resolve) => setTimeout(resolve, sourceId === 'manhwadesu' ? 700 : 400));
    try {
      return await source.getDetail(slug);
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
    const detail = await loadDetail(sourceId, slug);
    return {
      title: detail.title,
      description: detail.synopsis?.slice(0, 160) || undefined,
    };
  } catch {
    return { title: 'Komik tidak ditemukan' };
  }
}

export default function KomikDetailPage({ params }: PageProps) {
  return (
    <main className="container-page py-8 md:py-12 detail-page">
      <Suspense fallback={<DetailSkeleton />}>
        <DetailContent params={params} />
      </Suspense>
    </main>
  );
}

async function DetailContent({ params }: PageProps) {
  const { slug: rawSlug } = await params;
  const { sourceId, slug } = await resolveTarget(rawSlug);

  let detail;
  try {
    detail = await loadDetail(sourceId, slug);
  } catch (err) {
    console.error('[komik] gagal load detail', { sourceId, slug, err });
    notFound();
  }

  const coverUrl = detail.thumbnail
    ? `/api/image-proxy?url=${encodeURIComponent(detail.thumbnail)}`
    : '';

  const hasLastUpdate = typeof detail.last_updated === 'number';

  return (
    <>
      {coverUrl && (
        <div className="detail-ambient" aria-hidden="true">
          <img src={coverUrl} alt="" />
        </div>
      )}

      <div className="detail-hero">
        <div className="detail-cover">
          {coverUrl ? (
            <img src={coverUrl} alt={detail.title} />
          ) : (
            <div className="detail-cover-placeholder" aria-hidden="true" />
          )}
        </div>

        <div className="detail-info">
          <h1 className="detail-title">{detail.title}</h1>

          <div className="detail-actions">
            {detail.first_chapter ? (
              <Link
                href={`/baca/${encodeURIComponent(
                  slugWithSource(sourceId, detail.first_chapter.slug)
                )}`}
                className="btn btn-primary"
              >
                Baca dari awal
              </Link>
            ) : (
              <button className="btn btn-primary" disabled>
                Belum ada chapter
              </button>
            )}

            {detail.latest_chapter &&
              detail.latest_chapter.slug !== detail.first_chapter?.slug && (
                <Link
                  href={`/baca/${encodeURIComponent(
                    slugWithSource(sourceId, detail.latest_chapter.slug)
                  )}`}
                  className="btn btn-secondary"
                >
                  Chapter terbaru
                </Link>
              )}

            <BookmarkButton
              sourceId={sourceId}
              komikSlug={slug}
              title={detail.title}
              cover={detail.thumbnail || ''}
              type={detail.type || ''}
              totalChapters={detail.total_chapters || 0}
            />
          </div>

          <div className="info-table">
            <div className="info-row">
              <span className="info-label">Tipe</span>
              <span className="info-value">{detail.type || '-'}</span>
            </div>

            <div className="info-row">
              <span className="info-label">Status</span>
              <span className="info-value">{detail.status || '-'}</span>
            </div>

            <div className="info-row">
              <span className="info-label">Genre</span>
              <span className="info-value">
                {detail.genres.length > 0 ? (
                  <span className="info-chips">
                    {detail.genres.map((g: Genre) => {
                      // FIX: Bersihin prefix 'genre/' kalau ada
                      const cleanSlug = g.slug.replace(/^genre\//, '');
                      return (
                        <Link
                          key={cleanSlug}
                          href={`/genre/${cleanSlug}`}
                          className="genre-chip"
                        >
                          {g.name}
                        </Link>
                      );
                    })}
                  </span>
                ) : (
                  '-'
                )}
              </span>
            </div>

            <div className="info-row">
              <span className="info-label">
                {detail.chapter_unit === 'episode'
                  ? 'Jumlah Episode'
                  : 'Jumlah Chapter'}
              </span>
              <span className="info-value">
                {detail.total_chapters}{' '}
                {detail.chapter_unit === 'episode' ? 'episode' : 'chapter'}
              </span>
            </div>

            {hasLastUpdate && (
              <div className="info-row">
                <span className="info-label">Terakhir Update</span>
                <span className="info-value">
                  <ChapterTime
                    timestamp={detail.last_updated!}
                    precision={detail.last_updated_precision}
                    full
                  />
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {detail.synopsis && (
        <section className="detail-section">
          <h2 className="section-title">Sinopsis</h2>
          <p className="detail-synopsis">{detail.synopsis}</p>
        </section>
      )}

      {detail.chapters.length > 0 && (
        <section className="detail-section">
          <ChapterAccordion chapters={detail.chapters} sourceId={sourceId} />
        </section>
      )}
    </>
  );
}

function DetailSkeleton() {
  return (
    <>
      <div className="detail-hero">
        <div className="detail-cover">
          <div className="skeleton" style={{ width: '100%', height: '100%' }} />
        </div>
        <div className="detail-info">
          <div className="skeleton" style={{ height: '2rem', width: '80%' }} />
          <div className="skeleton" style={{ height: '2.75rem', width: '60%' }} />
          <div className="skeleton" style={{ height: '8rem', width: '100%' }} />
        </div>
      </div>
    </>
  );
}