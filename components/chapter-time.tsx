import type { DatePrecision } from '@/types/komiku';

// ============================================================
// CHAPTER TIME
// ------------------------------------------------------------
// Menampilkan tanggal update chapter dalam format konkret:
//   - Komiku    (precision "date")     → "29 Agu 2026"
//   - Shinigami (precision "datetime") → "12 Nov 2026, 18.45"
//
// Kenapa bukan "2 bulan lalu" lagi?
//   Semua judul Komiku memakai tanggal yang sama-sama lama, jadi teks
//   relative ("2 bulan lalu") selalu identik dan tidak informatif.
//   Tanggal konkret membuat tiap komik terlihat beda.
//
// Kenapa bukan komponen client?
//   Format dihitung dengan timeZone tetap (Asia/Jakarta) sehingga hasil
//   server & browser selalu sama — tidak ada hydration mismatch, dan
//   tanggalnya tetap tampil walau JavaScript belum jalan.
// ============================================================

const TIME_ZONE = 'Asia/Jakarta';

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const fullDateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const fullDateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function tidy(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').trim();
}

/** Label pendek untuk kartu: "29 Agu 2026" atau "12 Nov 2026, 18.45". */
export function formatChapterTime(
  timestamp: number,
  precision: DatePrecision = 'date'
): string {
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';

  const formatter =
    precision === 'datetime' ? dateTimeFormatter : dateFormatter;
  return tidy(formatter.format(date));
}

/** Detail lengkap untuk tooltip: "Sabtu, 29 Agustus 2026". */
export function formatFullChapterTime(
  timestamp: number,
  precision: DatePrecision = 'date'
): string {
  if (!Number.isFinite(timestamp)) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';

  if (precision !== 'datetime') {
    return tidy(fullDateFormatter.format(date));
  }

  return `${tidy(fullDateTimeFormatter.format(date))} WIB`;
}

interface ChapterTimeProps {
  timestamp: number;
  precision?: DatePrecision;
  className?: string;
  /** true = tampilkan versi lengkap (dipakai di halaman detail). */
  full?: boolean;
}

export function ChapterTime({
  timestamp,
  precision = 'date',
  className,
  full = false,
}: ChapterTimeProps) {
  const label = full
    ? formatFullChapterTime(timestamp, precision)
    : formatChapterTime(timestamp, precision);
  if (!label) return null;

  return (
    <time
      className={className}
      dateTime={new Date(timestamp).toISOString()}
      title={formatFullChapterTime(timestamp, precision)}
    >
      {label}
    </time>
  );
}
