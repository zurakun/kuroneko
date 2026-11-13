'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { getSourceClient } from '@/lib/source-cookie-client';

// ============================================================
// POPUP DONASI QRIS
// ------------------------------------------------------------
// Aturan tampil:
//   1. Pertama kali user membuka website (belum ada catatan).
//   2. User pindah server (catatan server berbeda dengan server aktif).
//   3. Sudah lewat 24 jam sejak terakhir ditutup (sekali sehari).
// Catatan disimpan di localStorage. Karena pindah server memicu reload
// halaman (lihat source-picker), komponen ini otomatis mengevaluasi ulang.
// ============================================================
const STORAGE_KEY = 'kuroneko:donate-seen';
const DAY_MS = 24 * 60 * 60 * 1000;
const SHOW_DELAY_MS = 900;

interface DonateRecord {
  at: number;
  server: string;
}

function shouldShow(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return true;

    const seen = JSON.parse(raw) as DonateRecord;
    const server = getSourceClient();

    const sameServer = seen?.server === server;
    const withinDay =
      typeof seen?.at === 'number' && Date.now() - seen.at < DAY_MS;

    return !(sameServer && withinDay);
  } catch {
    // localStorage diblokir / data rusak → tampilkan saja.
    return true;
  }
}

function markSeen(): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ at: Date.now(), server: getSourceClient() })
    );
  } catch {
    // abaikan: localStorage bisa diblokir mode privat
  }
}

export function DonateModal() {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    // Halaman login server hidden jangan ditutupi popup.
    if (pathname === '/hidden') return;

    const timer = window.setTimeout(() => {
      if (shouldShow()) setOpen(true);
    }, SHOW_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  const close = useCallback(() => {
    setOpen(false);
    markSeen();
  }, []);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    document.addEventListener('keydown', onKey);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, close]);

  if (!open) return null;

  return (
    <div className="donate-overlay" role="presentation" onClick={close}>
      <div
        className="donate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="donate-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          className="donate-close"
          onClick={close}
          aria-label="Tutup popup donasi"
        >
          ×
        </button>

        <div className="donate-body">
          <p className="donate-eyebrow">Dukung Kuroneko</p>
          <h2 id="donate-title" className="donate-title">
            Traktir server kami, yuk ☕
          </h2>

          <p className="donate-text">Hai teman-teman!</p>
          <p className="donate-text">
            Kami ingin website ini terus online dan bisa diakses kapan saja oleh
            Anda. Sayangnya, biaya server tidaklah gratis. Jika Anda merasa
            terbantu dengan konten di sini, Anda bisa ikut &ldquo;traktir&rdquo;
            server kami agar tetap menyala.
          </p>
          <p className="donate-text">
            Terima kasih banyak atas kebaikan dan dukungannya!
          </p>

          <a
            className="donate-qris"
            href="/qris-donasi.jpeg"
            target="_blank"
            rel="noopener noreferrer"
            title="Buka gambar QRIS ukuran penuh"
          >
            <img
              src="/qris-donasi.jpeg"
              alt="Kode QRIS donasi Fhmii Store — NMID ID1026559918903"
              width={1136}
              height={1600}
            />
          </a>
          <p className="donate-merchant">
            Fhmii Store · NMID ID1026559918903
          </p>
        </div>

        <div className="donate-actions">
          <a
            className="btn btn-secondary donate-download"
            href="/qris-donasi.jpeg"
            download="QRIS-Fhmii-Store.jpeg"
          >
            Download QRIS
          </a>
          <button
            type="button"
            className="btn btn-primary donate-cta"
            onClick={close}
          >
            Nanti saja
          </button>
        </div>
      </div>
    </div>
  );
}
