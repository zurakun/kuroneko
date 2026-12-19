'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SearchIcon } from './bottom-bar-icons';

// Pencarian memanjang setelah banner populer terlewat (scroll ke bawah)
// dan kembali jadi ikon saat scroll ke atas.
const EXPAND_AFTER_PX = 280;

// ============================================================
// HEADER BERANDA (mobile & tablet saja, < 1100px)
// ------------------------------------------------------------
// Awal  : logo + teks "Kuroneko" di kiri, ikon cari di kanan.
// Scroll ke bawah (lewat banner): ikon memanjang jadi kolom cari
//   selebar layar, logo memudar.
// Scroll ke atas / kembali ke atas: kembali jadi ikon.
// Halaman selain beranda tidak punya header di mobile.
// ============================================================
export function HomeHeader() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [scrollOpen, setScrollOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState('');

  const open = scrollOpen || focused || query.length > 0;

  useEffect(() => {
    let last = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;

      if (y < EXPAND_AFTER_PX) {
        setScrollOpen(false);
        last = y;
        return;
      }

      const delta = y - last;
      if (Math.abs(delta) < 6) return;
      // Loncatan besar (restore scroll / anchor) bukan gerakan user.
      if (Math.abs(delta) > 400) {
        last = y;
        return;
      }

      setScrollOpen(delta > 0);
      last = y;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    inputRef.current?.blur();
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <header className={`home-header ${open ? 'is-searching' : ''}`}>
      <div className="home-header-inner">
        <Link href="/" className="home-brand" aria-label="Kuroneko, ke beranda">
          <img
            src="/kuroneko-logo.png"
            alt=""
            className="home-brand-logo"
          />
          <span className="home-brand-text">Kuroneko</span>
        </Link>

        <form className="home-search" role="search" onSubmit={handleSubmit}>
          <button
            type="button"
            className="home-search-icon"
            aria-label="Cari komik"
            onClick={() => inputRef.current?.focus()}
          >
            <SearchIcon size={20} />
          </button>
          <input
            ref={inputRef}
            type="search"
            className="home-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Cari manga, manhwa, manhua..."
            aria-label="Cari komik"
            tabIndex={open ? 0 : -1}
          />
        </form>
      </div>
    </header>
  );
}