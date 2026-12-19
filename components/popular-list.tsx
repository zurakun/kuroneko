import Link from 'next/link';
import type { ComicCard } from '@/types/komiku';
import type { SourceId } from '@/lib/sources/types';
import { slugWithSource } from '@/lib/sources/utils';
import { ComicCover } from './comic-cover';
import { RelativeTime } from './relative-time';

interface PopularListProps {
  comics: ComicCard[];
  sourceId: SourceId;
  startRank?: number;
  priorityCount?: number;
}

// Daftar peringkat komik populer: baris rapi dengan nomor urut, cover,
// judul, genre/tipe, jumlah chapter, dan waktu update terakhir.
export function PopularList({
  comics,
  sourceId,
  startRank = 1,
  priorityCount = 3,
}: PopularListProps) {
  return (
    <ol className="rank-list">
      {comics.map((comic, i) => {
        const rank = startRank + i;
        const href = `/komik/${encodeURIComponent(
          slugWithSource(sourceId, comic.slug)
        )}`;
        const tag = comic.genre || comic.type || '';
        const hasTime = typeof comic.latest_chapter_time === 'number';

        return (
          <li key={`${comic.slug}-${rank}`} className="rank-item">
            <Link
              href={href}
              className={`rank-card ${rank <= 3 ? 'is-top' : ''}`}
              aria-label={`Peringkat ${rank}: ${comic.title}`}
            >
              <span className="rank-num" aria-hidden="true">
                {String(rank).padStart(2, '0')}
              </span>

              <span className="rank-cover">
                <ComicCover
                  src={
                    comic.thumbnail
                      ? `/api/image-proxy?url=${encodeURIComponent(comic.thumbnail)}`
                      : ''
                  }
                  alt={comic.title}
                  priority={i < priorityCount}
                />
              </span>

              <span className="rank-info">
                <span className="rank-title">{comic.title}</span>
                <span className="rank-meta">
                  {tag && <span className="rank-tag">{tag}</span>}
                  {comic.total_chapters && (
                    <span className="rank-meta-item">
                      {comic.total_chapters}
                    </span>
                  )}
                  {hasTime && (
                    <span className="rank-meta-item">
                      <RelativeTime timestamp={comic.latest_chapter_time!} />
                    </span>
                  )}
                </span>
              </span>

              <span className="rank-arrow" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
