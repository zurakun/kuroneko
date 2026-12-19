'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { ThemeToggle } from './theme-toggle';
import { SourcePicker } from './source-picker';
import { Avatar } from './avatar';
import { useAuth } from './auth-provider';
import { useHydrated } from './use-hydrated';
import { HomeHeader } from './home-header';
import { SearchIcon, UserIcon } from './bottom-bar-icons';

// ============================================================
// TOP BAR
// ------------------------------------------------------------
// Mobile & tablet (< 1100px):
//   top bar ini disembunyikan. Hanya Beranda yang punya header
//   (components/home-header.tsx); halaman lain tanpa top bar.
//   Navigasi utama dan pencarian ada di BottomBar (tab Jelajah).
// Desktop (>= 1100px):
//   menu lengkap, pencarian, server, tema, dan tombol profil.
//   BottomBar disembunyikan di ukuran ini.
// ============================================================
const NAV_LINKS = [
  { href: '/latest', label: 'Baru masuk' },
  { href: '/popular', label: 'Sering dibaca' },
  { href: '/genre', label: 'Genre' },
  { href: '/riwayat', label: 'Riwayat' },
  { href: '/bookmark', label: 'Bookmark' },
];

const TYPE_LINKS = [
  { href: '/type/manga', label: 'Manga' },
  { href: '/type/manhwa', label: 'Manhwa' },
  { href: '/type/manhua', label: 'Manhua' },
];

export function Navbar() {
  const pathname = usePathname();
  // Halaman yang sudah punya kolom cari sendiri: pencarian top bar disembunyikan.
  const isSearch = pathname === '/search' || pathname === '/jelajah';

  return (
    <>
    <header className="navbar">
      <div className="navbar-inner">
        <Link href="/" className="navbar-brand" aria-label="Kuroneko, ke beranda">
          <img src="/kuroneko-logo.png" alt="Kuroneko" className="navbar-logo" />
        </Link>

        <nav className="navbar-links" aria-label="Menu utama">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`navbar-link ${isActive(pathname, link.href) ? 'is-active' : ''}`}
            >
              {link.label}
            </Link>
          ))}

          <span className="navbar-divider" aria-hidden="true" />

          {TYPE_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`navbar-link navbar-link-type ${
                isActive(pathname, link.href) ? 'is-active' : ''
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <Suspense fallback={<div className="flex-1" />}>
          <SearchSection hidden={isSearch} />
        </Suspense>

        {/* Desktop */}
        <div className="navbar-desktop-actions">
          <SourcePicker />
          <ThemeToggle />
          <ProfileLink active={pathname === '/profil'} />
        </div>
      </div>
    </header>
    {pathname === '/' && <HomeHeader />}
    </>
  );
}

function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(href + '/');
}

function ProfileLink({ active }: { active: boolean }) {
  const { status, user } = useAuth();
  const hydrated = useHydrated();
  const signedIn = hydrated && (status === 'authed' || status === 'guest');

  return (
    <Link
      href="/profil"
      className={`icon-btn navbar-profile ${active ? 'is-active' : ''}`}
      aria-label="Profil"
      title="Profil"
    >
      {signedIn ? <Avatar user={user} size={26} /> : <UserIcon size={18} />}
    </Link>
  );
}

function SearchSection({ hidden }: { hidden: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState('');

  if (hidden) return <div className="flex-1 navbar-spacer" />;

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <form onSubmit={handleSearch} className="search-bar navbar-search-desktop">
      <SearchIcon size={18} />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari komik..."
        aria-label="Cari komik"
      />
    </form>
  );
}