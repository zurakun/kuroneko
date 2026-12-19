'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from './auth-provider';
import { Avatar } from './avatar';
import { useHydrated } from './use-hydrated';
import { useTheme } from './theme-provider';
import { useMotionEnabled, usePrefs, useSpring } from './prefs-provider';
import {
  CheckIcon,
  GoogleIcon,
  MonitorIcon,
  MoonIcon,
  ServerIcon,
  SunIcon,
} from './bottom-bar-icons';
import {
  getSourceClient,
  setSourceClient,
  SOURCE_INFO,
  PUBLIC_SOURCES,
} from '@/lib/source-cookie-client';
import type { SourceId } from '@/lib/sources/types';

export const THEME_OPTIONS = [
  { id: 'light', label: 'Terang', Icon: SunIcon },
  { id: 'dark', label: 'Gelap', Icon: MoonIcon },
  { id: 'system', label: 'Sistem', Icon: MonitorIcon },
] as const;

// ============================================================
// AKUN
// ============================================================
export function AccountCard() {
  const {
    status,
    user,
    firebaseReady,
    busy,
    error,
    clearError,
    signInWithGoogle,
    continueAsGuest,
    signOut,
  } = useAuth();
  const hydrated = useHydrated();

  if (!hydrated || status === 'loading') {
    return (
      <div className="bb-account">
        <div className="skeleton" style={{ width: 48, height: 48, borderRadius: 999 }} />
        <div className="bb-account-text">
          <div className="skeleton" style={{ height: 14, width: '60%' }} />
          <div className="skeleton" style={{ height: 12, width: '40%', marginTop: 8 }} />
        </div>
      </div>
    );
  }

  if (status === 'authed') {
    return (
      <div className="bb-account">
        <Avatar user={user} size={48} />
        <div className="bb-account-text">
          <p className="bb-account-name">{user?.name || 'Pengguna Kuroneko'}</p>
          {user?.email && <p className="bb-account-sub">{user.email}</p>}
        </div>
        <button
          type="button"
          className="bb-btn bb-btn-ghost"
          onClick={signOut}
          disabled={busy}
        >
          Keluar
        </button>
        {error && <p className="bb-error">{error}</p>}
      </div>
    );
  }

  const googleButton = (
    <button
      type="button"
      className="bb-btn bb-btn-google"
      onClick={() => {
        clearError();
        void signInWithGoogle();
      }}
      disabled={busy || !firebaseReady}
      title={
        firebaseReady
          ? undefined
          : 'Firebase belum dikonfigurasi (isi NEXT_PUBLIC_FIREBASE_* di .env.local)'
      }
    >
      <GoogleIcon />
      {busy ? 'Membuka Google…' : 'Masuk dengan Google'}
    </button>
  );

  const notReadyNote = !firebaseReady && (
    <p className="bb-account-hint">
      Login Google belum aktif — Firebase belum dikonfigurasi.
    </p>
  );

  if (status === 'guest') {
    return (
      <div className="bb-account is-stack">
        <div className="bb-account-row">
          <Avatar user={null} size={48} />
          <div className="bb-account-text">
            <p className="bb-account-name">Mode tamu</p>
            <p className="bb-account-sub">Data tersimpan di browser ini saja.</p>
          </div>
        </div>
        {googleButton}
        {notReadyNote}
        {error && <p className="bb-error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="bb-account is-stack">
      <div className="bb-account-row">
        <Avatar user={null} size={48} />
        <div className="bb-account-text">
          <p className="bb-account-name">Masuk ke Kuroneko</p>
          <p className="bb-account-sub">
            Simpan riwayat &amp; bookmark-mu. Sinkron antar perangkat menyusul.
          </p>
        </div>
      </div>
      {googleButton}
      <button
        type="button"
        className="bb-btn bb-btn-ghost"
        onClick={continueAsGuest}
        disabled={busy}
      >
        Lanjut sebagai tamu
      </button>
      {notReadyNote}
      {error && <p className="bb-error">{error}</p>}
    </div>
  );
}

// ============================================================
// TEMA (memakai ThemeProvider yang sudah ada)
// ============================================================
export function ThemeSegmented() {
  const themeCtx = useTheme();
  const spring = useSpring();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const mode = mounted ? (themeCtx?.mode ?? 'system') : null;

  return (
    <div className="bb-segmented" role="radiogroup" aria-label="Tema">
      {THEME_OPTIONS.map(({ id, label, Icon }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            className={`bb-segment ${active ? 'is-active' : ''}`}
            onClick={() => themeCtx?.setMode(id)}
          >
            {active && (
              <motion.span
                layoutId="bb-theme-pill"
                className="bb-segment-pill"
                transition={spring}
              />
            )}
            <span className="bb-segment-content">
              <Icon size={16} />
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ============================================================
// SERVER (logika sama persis dengan SourcePicker lama)
// ============================================================
export function ServerList({ onDone }: { onDone?: () => void }) {
  const router = useRouter();
  const motionOn = useMotionEnabled();
  const [mounted, setMounted] = useState(false);
  const [current, setCurrent] = useState<SourceId>('komiku');

  useEffect(() => {
    setMounted(true);
    setCurrent(getSourceClient());
  }, []);

  const handleSelect = (source: SourceId) => {
    if (source === current) return;

    // Keluar dari server hidden = cabut token aksesnya juga.
    if (current === 'manhwadesu' && source !== 'manhwadesu') {
      fetch('/api/hidden/login', { method: 'DELETE' }).catch(() => {});
    }

    setSourceClient(source);
    setCurrent(source);
    onDone?.();
    router.refresh();
    // Full reload biar server component re-render dengan cookie baru
    setTimeout(() => window.location.reload(), 100);
  };

  return (
    <div className="bb-list">
      {mounted && current === 'manhwadesu' && (
        <p className="bb-account-hint">
          Server hidden aktif. Pilih server lain untuk keluar.
        </p>
      )}
      {PUBLIC_SOURCES.map((id) => {
        const active = mounted && current === id;
        return (
          <button
            key={id}
            type="button"
            className={`bb-row ${active ? 'is-active' : ''}`}
            onClick={() => handleSelect(id)}
            aria-pressed={active}
          >
            <span className="bb-row-icon">
              <ServerIcon size={18} />
            </span>
            <span className="bb-row-label">{SOURCE_INFO[id].name}</span>
            <AnimatePresence initial={false}>
              {active && (
                <motion.span
                  key="check"
                  className="bb-row-check"
                  initial={motionOn ? { scale: 0, rotate: -40 } : false}
                  animate={{ scale: 1, rotate: 0 }}
                  exit={motionOn ? { scale: 0 } : { scale: 0, transition: { duration: 0 } }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                >
                  <CheckIcon size={16} />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}

// ============================================================
// PREFERENSI
// ============================================================
export function PrefSwitches() {
  const { prefs, setPref } = usePrefs();
  const hydrated = useHydrated();

  return (
    <div className="bb-list">
      <SwitchRow
        label="Sembunyikan bar saat scroll"
        hint="Bar muncul lagi saat scroll ke atas"
        checked={hydrated ? prefs.autoHideBar : true}
        onChange={(v) => setPref('autoHideBar', v)}
      />
      <SwitchRow
        label="Animasi halus"
        hint="Matikan kalau perangkat terasa berat"
        checked={hydrated ? prefs.animations : true}
        onChange={(v) => setPref('animations', v)}
      />
    </div>
  );
}

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const motionOn = useMotionEnabled();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="bb-row"
      onClick={() => onChange(!checked)}
    >
      <span className="bb-row-text">
        <span className="bb-row-label">{label}</span>
        {hint && <span className="bb-row-hint">{hint}</span>}
      </span>
      <span className={`bb-switch ${checked ? 'is-on' : ''}`} aria-hidden="true">
        <motion.span
          className="bb-switch-knob"
          layout
          transition={
            motionOn
              ? { type: 'spring', stiffness: 600, damping: 32 }
              : { duration: 0 }
          }
        />
      </span>
    </button>
  );
}