import { Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ComicCard } from '@/components/comic-card';
import { ComicGrid } from '@/components/comic-grid';
import { Pagination } from '@/components/pagination';
import { SearchForm } from '@/components/search-form';
import {
  HorizontalNav,
  type HorizontalNavItem,
} from '@/components/horizontal-nav';
import { GENRES, findGenre } from '@/lib/genres';
import { getSourceFromCookie } from '@/lib/source-cookie';
import { getSource } from '@/lib/sources';
import type { SourceId } from '@/lib/sources/types';
import {
  WEEKDAYS,
  getWebtoonSchedule,
  parseWeekday,
  todayWeekday,
  type WeekdayId,
} from '@/lib/webtoon-schedule';
import type { ComicCard as ComicCardType } from '@/types/komiku';

export const maxDuration = 60;

export const metadata: Metadata = {
  title: 'Jelajah',
  description: 'Jelajahi komik berdasarkan tipe, genre, atau cari langsung.',
};

interface PageProps {
  searchParams: Promise<{ c?: string; g?: string; d?: string; page?: string }>;
}

const TYPES = [
  { id: 'manga', label: 'Manga', desc: 'Komik Jepang' },
  { id: 'manhwa', label: 'Manhwa', desc: 'Komik Korea' },
  { id: 'manhua', label: 'Manhua', desc: 'Komik China' },
] as const;

type TypeId = (typeof TYPES)[number]['id'];
type Category = 'semua' | TypeId | 'genre' | 'jadwal';

// Genre yang ditampilkan sebagai baris di tab "Semua".
const FEED_GENRES = ['aksi', 'romantis', 'komedi', 'horor'];
// Genre yang ditampilkan sebagai baris di tab "Genre" (belum memilih genre).
const GENRE_OVERVIEW = GENRES.slice(0, 8).map((g) => g.slug);

const RAIL_LIMIT = 12;

function parseCategory(value: string | undefined, isWebtoon: boolean): Category {
  const v = (value ?? '').toLowerCase();
  if (v === 'genre') return 'genre';
  if (isWebtoon) return v === 'jadwal' ? 'jadwal' : 'semua';
  if (v === 'manga' || v === 'manhwa' || v === 'manhua') return v;
  return 'semua';
}

function buildCategories(isWebtoon: boolean): HorizontalNavItem[] {
  const all: HorizontalNavItem = { id: 'semua', label: 'Semua', href: '/jelajah' };
  const genre: HorizontalNavItem = {
    id: 'genre',
    label: 'Genre',
    href: '/jelajah?c=genre',
  };

  // Webtoon tidak punya pembagian manga/manhwa/manhua, tapi punya jadwal.
  if (isWebtoon) {
    return [
      all,
      { id: 'jadwal', label: 'Jadwal', href: '/jelajah?c=jadwal' },
      genre,
    ];
  }

  return [
    all,
    ...TYPES.map((t) => ({
      id: t.id,
      label: t.label,
      href: `/jelajah?c=${t.id}`,
    })),
    genre,
  ];
}

export default async function JelajahPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const sourceId = await getSourceFromCookie();
  const isWebtoon = sourceId === 'webtoon';

  const category = parseCategory(sp.c, isWebtoon);
  const genre = category === 'genre' ? findGenre(sp.g) : undefined;
  const day = parseWeekday(sp.d);
  const page = Math.max(1, Number(sp.page) || 1);

  const genreItems: HorizontalNavItem[] = [
    { id: 'all', label: 'Semua genre', href: '/jelajah?c=genre' },
    ...GENRES.map((g) => ({
      id: g.slug,
      label: g.label,
      href: `/jelajah?c=genre&g=${g.slug}`,
    })),
  ];

  const today = todayWeekday();
  const dayItems: HorizontalNavItem[] = WEEKDAYS.map((d) => ({
    id: d.id,
    label: d.label,
    href: `/jelajah?c=jadwal&d=${d.id}`,
    dot: d.id === today,
  }));

  return (
    <main className="container-page py-8 md:py-12 jelajah-page">
      <header className="jelajah-header">
        <h1
          className="section-title"
          style={{ fontSize: 'var(--text-3xl)' }}
        >
          Temukan komik
        </h1>
        <div className="jelajah-search">
          <Suspense
            fallback={<div className="skeleton" style={{ height: '3rem' }} />}
          >
            <SearchForm />
          </Suspense>
        </div>
      </header>

      <div className="hnav-sticky">
        <HorizontalNav
          items={buildCategories(isWebtoon)}
          activeId={category}
          layoutId="hnav-category-pill"
          label="Kategori"
        />
      </div>

      {category === 'genre' && (
        <div className="hnav-sub">
          <HorizontalNav
            items={genreItems}
            activeId={genre?.slug ?? 'all'}
            layoutId="hnav-genre-pill"
            label="Pilih genre"
            variant="secondary"
          />
        </div>
      )}

      {category === 'jadwal' && (
        <div className="hnav-sub">
          <HorizontalNav
            items={dayItems}
            activeId={day}
            layoutId="hnav-day-pill"
            label="Pilih hari"
            variant="secondary"
          />
        </div>
      )}

      <div className="jelajah-content">
        {category === 'semua' && (
          <Feed sourceId={sourceId} isWebtoon={isWebtoon} today={today} />
        )}

        {category === 'genre' && !genre && (
          <div className="jelajah-feed">
            {GENRE_OVERVIEW.map((slug) => (
              <GenreRail key={slug} sourceId={sourceId} slug={slug} />
            ))}
          </div>
        )}

        <Suspense
          key={`${category}-${genre?.slug ?? ''}-${day}-${page}`}
          fallback={
            category === 'semua' || (category === 'genre' && !genre) ? null : (
              <GridSkeleton />
            )
          }
        >
          {(category === 'manga' ||
            category === 'manhwa' ||
            category === 'manhua') && (
            <TypeResults sourceId={sourceId} type={category} page={page} />
          )}
          {category === 'genre' && genre && (
            <GenreResults
              sourceId={sourceId}
              slug={genre.slug}
              label={genre.label}
              page={page}
            />
          )}
          {category === 'jadwal' && <ScheduleView day={day} today={today} />}
        </Suspense>
      </div>
    </main>
  );
}

// ============================================================
// FEED (tab Semua): baris geser horizontal berisi komik campuran
// ============================================================
function Feed({
  sourceId,
  isWebtoon,
  today,
}: {
  sourceId: SourceId;
  isWebtoon: boolean;
  today: WeekdayId;
}) {
  const source = getSource(sourceId);

  return (
    <div className="jelajah-feed">
      {isWebtoon ? (
        <>
          <RailBlock
            title="Rilis hari ini"
            href={`/jelajah?c=jadwal&d=${today}`}
            sourceId={sourceId}
            load={async () => (await getWebtoonSchedule())[today]}
          />
          <RailBlock
            title="Sering dibaca"
            href="/popular"
            sourceId={sourceId}
            load={async () => (await source.getPopular({ page: 1 })).items}
          />
        </>
      ) : (
        TYPES.map((t) => (
          <RailBlock
            key={t.id}
            title={t.label}
            href={`/jelajah?c=${t.id}`}
            sourceId={sourceId}
            load={async () => (await source.getByType(t.id, { page: 1 })).items}
          />
        ))
      )}

      {FEED_GENRES.map((slug) => (
        <GenreRail key={slug} sourceId={sourceId} slug={slug} />
      ))}
    </div>
  );
}

function GenreRail({ sourceId, slug }: { sourceId: SourceId; slug: string }) {
  const genre = findGenre(slug);
  if (!genre) return null;
  const source = getSource(sourceId);

  return (
    <RailBlock
      title={genre.label}
      href={`/jelajah?c=genre&g=${genre.slug}`}
      sourceId={sourceId}
      load={async () => (await source.getByGenre(genre.slug, { page: 1 })).items}
    />
  );
}

// Tiap baris punya Suspense sendiri, jadi halaman tampil bertahap
// dan satu baris yang lambat/gagal tidak menahan yang lain.
function RailBlock(props: {
  title: string;
  href: string;
  sourceId: SourceId;
  load: () => Promise<ComicCardType[]>;
}) {
  return (
    <Suspense fallback={<RailSkeleton title={props.title} />}>
      <Rail {...props} />
    </Suspense>
  );
}

async function Rail({
  title,
  href,
  sourceId,
  load,
}: {
  title: string;
  href: string;
  sourceId: SourceId;
  load: () => Promise<ComicCardType[]>;
}) {
  let items: ComicCardType[] = [];
  try {
    items = (await load()) ?? [];
  } catch {
    return null; // baris yang gagal dilewati, bukan error satu halaman
  }
  if (items.length === 0) return null;

  return (
    <section className="jelajah-section">
      <div className="section-header">
        <h2 className="jelajah-section-title">{title}</h2>
        <Link href={href} scroll={false} className="section-header-link">
          Lihat semua
          <span className="arrow" aria-hidden="true">
            →
          </span>
        </Link>
      </div>
      <div className="rail">
        <div className="rail-scroll">
          {items.slice(0, RAIL_LIMIT).map((comic, i) => (
            <div className="rail-item" key={`${title}-${comic.slug}-${i}`}>
              <ComicCard comic={comic} sourceId={sourceId} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function RailSkeleton({ title }: { title: string }) {
  return (
    <section className="jelajah-section" aria-busy="true">
      <div className="section-header">
        <h2 className="jelajah-section-title">{title}</h2>
      </div>
      <div className="rail">
        <div className="rail-scroll">
          {Array.from({ length: 5 }).map((_, i) => (
            <div className="rail-item" key={i}>
              <div className="comic-card">
                <div className="comic-card-cover skeleton" />
                <div
                  className="skeleton"
                  style={{ height: '1rem', width: '80%' }}
                />
                <div
                  className="skeleton"
                  style={{ height: '0.75rem', width: '50%' }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ============================================================
// KONTEN TAB LAIN
// ============================================================
async function TypeResults({
  sourceId,
  type,
  page,
}: {
  sourceId: SourceId;
  type: TypeId;
  page: number;
}) {
  const meta = TYPES.find((t) => t.id === type)!;

  let items: ComicCardType[] = [];
  try {
    const data = await getSource(sourceId).getByType(type, { page });
    items = data.items ?? [];
  } catch (err) {
    console.error('[jelajah] gagal memuat tipe', type, err);
    return <div className="empty-state">Server lagi sibuk. Coba lagi bentar.</div>;
  }

  if (items.length === 0) {
    return <div className="empty-state">Belum ada komik {meta.label}.</div>;
  }

  return (
    <>
      <p className="jelajah-hint">{meta.desc} yang lagi update.</p>
      <ComicGrid comics={items} priorityCount={4} keyPrefix={`jl-${type}-`} />
      <Pagination
        currentPage={page}
        hasNext={items.length >= 20}
        hasPrev={page > 1}
      />
    </>
  );
}

async function GenreResults({
  sourceId,
  slug,
  label,
  page,
}: {
  sourceId: SourceId;
  slug: string;
  label: string;
  page: number;
}) {
  let items: ComicCardType[] = [];
  try {
    const data = await getSource(sourceId).getByGenre(slug, { page });
    items = data.items ?? [];
  } catch (err) {
    console.error('[jelajah] gagal memuat genre', slug, err);
    return <div className="empty-state">Server lagi sibuk. Coba lagi bentar.</div>;
  }

  if (items.length === 0) {
    return (
      <div className="empty-state">
        Belum ada komik genre <strong>{label}</strong> di server ini. Coba
        genre lain.
      </div>
    );
  }

  return (
    <>
      <p className="jelajah-hint">Genre {label}</p>
      <ComicGrid comics={items} priorityCount={4} keyPrefix={`jl-genre-${slug}-`} />
      <Pagination
        currentPage={page}
        hasNext={items.length >= 20}
        hasPrev={page > 1}
      />
    </>
  );
}

async function ScheduleView({
  day,
  today,
}: {
  day: WeekdayId;
  today: WeekdayId;
}) {
  const meta = WEEKDAYS.find((d) => d.id === day)!;

  let items: ComicCardType[] = [];
  try {
    items = (await getWebtoonSchedule())[day];
  } catch (err) {
    console.error('[jelajah] gagal memuat jadwal', day, err);
    return <div className="empty-state">Jadwal belum bisa dimuat. Coba lagi bentar.</div>;
  }

  return (
    <>
      <p className="jelajah-hint">
        {items.length} judul rilis hari {meta.label}
        {day === today ? ' (hari ini)' : ''}. Jadwal diperkirakan dari hari
        rilis episode terbaru, waktu WIB.
      </p>
      {items.length === 0 ? (
        <div className="empty-state">
          Belum ada judul yang terdeteksi rilis di hari {meta.label}.
        </div>
      ) : (
        <ComicGrid comics={items} priorityCount={4} keyPrefix={`jl-day-${day}-`} />
      )}
    </>
  );
}

function GridSkeleton() {
  return (
    <div className="comic-grid">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="comic-card">
          <div className="comic-card-cover skeleton" />
          <div className="skeleton" style={{ height: '1rem', width: '80%' }} />
          <div className="skeleton" style={{ height: '0.75rem', width: '50%' }} />
        </div>
      ))}
    </div>
  );
}