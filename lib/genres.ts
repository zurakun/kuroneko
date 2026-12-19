// Daftar genre untuk halaman Jelajah.
export const GENRES: { slug: string; label: string }[] = [
  { slug: 'aksi', label: 'Aksi' },
  { slug: 'komedi', label: 'Komedi' },
  { slug: 'romantis', label: 'Romantis' },
  { slug: 'drama', label: 'Drama' },
  { slug: 'shounen', label: 'Shounen' },
  { slug: 'petualangan', label: 'Petualangan' },
  { slug: 'school-life', label: 'School Life' },
  { slug: 'slice-of-life', label: 'Slice of Life' },
  { slug: 'seinen', label: 'Seinen' },
  { slug: 'supernatural', label: 'Supernatural' },
  { slug: 'bela-diri', label: 'Bela Diri' },
  { slug: 'ecchi', label: 'Ecchi' },
  { slug: 'harem', label: 'Harem' },
  { slug: 'shoujo', label: 'Shoujo' },
  { slug: 'misteri', label: 'Misteri' },
  { slug: 'sejarah', label: 'Sejarah' },
  { slug: 'sihir', label: 'Sihir' },
  { slug: 'fiksi-ilmiah', label: 'Fiksi Ilmiah' },
  { slug: 'psikologis', label: 'Psikologis' },
  { slug: 'horor', label: 'Horor' },
  { slug: 'reinkarnasi', label: 'Reinkarnasi' },
  { slug: 'dewasa', label: 'Dewasa' },
  { slug: 'tragedi', label: 'Tragedi' },
];

export function findGenre(slug: string | undefined) {
  if (!slug) return undefined;
  return GENRES.find((g) => g.slug === slug.toLowerCase());
}