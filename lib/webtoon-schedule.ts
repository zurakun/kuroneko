// Jadwal update Webtoon (Senin - Minggu).
//
// API Webtoon yang dipakai di lib/sources/webtoon.ts tidak menyediakan
// hari rilis (parameter weekday diabaikan server). Jadi jadwal DIPERKIRAKAN
// dari hari rilis episode terbaru tiap judul (zona waktu WIB): judul yang
// punya episode baru dalam 7 hari terakhir dimasukkan ke hari rilisnya.
// Judul yang rilis lebih dari sekali seminggu hanya muncul di satu hari
// (hari rilis terakhir), dan judul yang sedang hiatus tidak ikut tampil.
import { webtoonSource } from '@/lib/sources/webtoon';
import type { ComicCard } from '@/types/komiku';

export const WEEKDAYS = [
  { id: 'senin', label: 'Senin', en: 'Mon' },
  { id: 'selasa', label: 'Selasa', en: 'Tue' },
  { id: 'rabu', label: 'Rabu', en: 'Wed' },
  { id: 'kamis', label: 'Kamis', en: 'Thu' },
  { id: 'jumat', label: 'Jumat', en: 'Fri' },
  { id: 'sabtu', label: 'Sabtu', en: 'Sat' },
  { id: 'minggu', label: 'Minggu', en: 'Sun' },
] as const;

export type WeekdayId = (typeof WEEKDAYS)[number]['id'];

const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PAGES = 40;
const PAGE_SIZE = 24;

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jakarta',
  weekday: 'short',
});

export function weekdayOf(timestamp: number): WeekdayId {
  const short = formatter.format(new Date(timestamp));
  return WEEKDAYS.find((d) => d.en === short)?.id ?? 'senin';
}

export function todayWeekday(): WeekdayId {
  return weekdayOf(Date.now());
}

export function parseWeekday(value: string | undefined): WeekdayId {
  const v = (value ?? '').toLowerCase();
  return WEEKDAYS.find((d) => d.id === v)?.id ?? todayWeekday();
}

export async function getWebtoonSchedule(): Promise<
  Record<WeekdayId, ComicCard[]>
> {
  const schedule: Record<WeekdayId, ComicCard[]> = {
    senin: [],
    selasa: [],
    rabu: [],
    kamis: [],
    jumat: [],
    sabtu: [],
    minggu: [],
  };

  const cutoff = Date.now() - WINDOW_MS;

  // getLatest sudah terurut dari episode terbaru dan dilayani dari cache
  // katalog di memori, jadi memanggilnya berulang murah.
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await webtoonSource.getLatest(page);
    const items = result.items ?? [];
    if (items.length === 0) break;

    let reachedOld = false;
    for (const item of items) {
      const time = item.latest_chapter_time;
      if (!time) continue;
      if (time < cutoff) {
        reachedOld = true;
        continue;
      }
      schedule[weekdayOf(time)].push(item);
    }

    if (reachedOld || items.length < PAGE_SIZE) break;
  }

  return schedule;
}