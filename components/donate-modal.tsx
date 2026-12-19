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

function WhatsAppIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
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

          <div className="donate-channel">
            <span className="donate-channel-icon" aria-hidden="true">
              <WhatsAppIcon />
            </span>
            <div className="donate-channel-info">
              <span className="donate-channel-label">
                Saluran WhatsApp
              </span>
              <strong className="donate-channel-name">Zura OFC</strong>
              <span className="donate-channel-desc">
                Info update komik &amp; pengumuman biar nggak ketinggalan.
              </span>
            </div>
            <a
              className="donate-channel-cta"
              href="https://whatsapp.com/channel/0029VbDWE5UCHDyk8H4iXm0C"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Ikuti saluran WhatsApp Zura OFC"
            >
              Ikuti
            </a>
          </div>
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
