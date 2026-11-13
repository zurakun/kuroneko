import Link from 'next/link';
import type { ComicCard as ComicCardType } from '@/types/komiku';
import type { SourceId } from '@/lib/sources/types';
import { slugWithSource } from '@/lib/sources/utils';
import { RelativeTime } from './relative-time';
import { ComicCover } from './comic-cover';

interface ComicCardProps {
  comic: ComicCardType;
  sourceId: SourceId;
  priority?: boolean;
}

export function ComicCard({ comic, sourceId, priority = false }: ComicCardProps) {
  const badge = comic.genre || comic.type;
  const hasTime = typeof comic.latest_chapter_time === 'number';
  const href = `/komik/${encodeURIComponent(slugWithSource(sourceId, comic.slug))}`;

  return (
    <Link href={href} className="comic-card">
      <div className="comic-card-cover">
        <ComicCover
          src={
            comic.thumbnail
              ? `/api/image-proxy?url=${encodeURIComponent(comic.thumbnail)}`
              : ''
          }
          alt={comic.title}
          priority={priority}
        />
        {badge && <span className="comic-card-badge">{badge}</span>}
      </div>
      <h3 className="comic-card-title">{comic.title}</h3>
      {comic.total_chapters && (
        <p className="comic-card-meta">
          {comic.total_chapters}
          {hasTime && (
            <>
              {' · '}
              <RelativeTime
                timestamp={comic.latest_chapter_time!}
                className="comic-card-time"
              />
            </>
          )}
        </p>
      )}
      {!comic.total_chapters && hasTime && (
        <p className="comic-card-meta">
          <RelativeTime
            timestamp={comic.latest_chapter_time!}
            className="comic-card-time"
          />
        </p>
      )}
    </Link>
  );
}
