import type { ComicCard as ComicCardType } from '@/types/komiku';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { ComicCard } from './comic-card';

interface ComicGridProps {
  comics: ComicCardType[];
  priorityCount?: number;
  keyPrefix?: string;
}

export async function ComicGrid({
  comics,
  priorityCount = 0,
  keyPrefix = '',
}: ComicGridProps) {
  if (!comics.length) return null;

  // Sumber aktif dipakai untuk memberi prefix pada link detail, supaya
  // link tetap menunjuk sumber yang benar walau cookie berubah.
  const sourceId = await getSourceFromCookie();

  return (
    <div className="comic-grid">
      {comics.map((comic, i) => (
        <ComicCard
          key={`${keyPrefix}${comic.slug || 'comic'}-${i}`}
          comic={comic}
          sourceId={sourceId}
          priority={i < priorityCount}
        />
      ))}
    </div>
  );
}
