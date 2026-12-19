'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useReducedMotion, type Transition } from 'motion/react';
import { useHydrated } from './use-hydrated';

// ============================================================
// PREFERENSI PENGGUNA
// ------------------------------------------------------------
// Disimpan lokal (localStorage). Context ini juga disiapkan supaya
// fitur lain (mis. reader) nanti bisa ikut membaca pengaturan dari
// menu Profil dengan cukup memanggil usePrefs().
// ============================================================
export interface Prefs {
  /** Bottom bar otomatis sembunyi saat scroll ke bawah. */
  autoHideBar: boolean;
  /** Animasi halus (motion). Mati = semua transisi instan. */
  animations: boolean;
}

const STORAGE_KEY = 'kuroneko:prefs';
const DEFAULTS: Prefs = { autoHideBar: true, animations: true };

interface PrefsContextValue {
  prefs: Prefs;
  setPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
}

const PrefsContext = createContext<PrefsContextValue | null>(null);

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<Prefs>;
      setPrefs({
        autoHideBar:
          typeof parsed.autoHideBar === 'boolean'
            ? parsed.autoHideBar
            : DEFAULTS.autoHideBar,
        animations:
          typeof parsed.animations === 'boolean'
            ? parsed.animations
            : DEFAULTS.animations,
      });
    } catch {}
  }, []);

  // Dipakai CSS untuk mematikan transisi saat animasi dimatikan.
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-motion',
      prefs.animations ? 'on' : 'off'
    );
  }, [prefs.animations]);

  const setPref = useCallback(
    <K extends keyof Prefs>(key: K, value: Prefs[K]) => {
      setPrefs((prev) => {
        const next = { ...prev, [key]: value };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    []
  );

  const value = useMemo(() => ({ prefs, setPref }), [prefs, setPref]);

  return (
    <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
  );
}

export function usePrefs(): PrefsContextValue {
  const ctx = useContext(PrefsContext);
  return ctx ?? { prefs: DEFAULTS, setPref: () => {} };
}

/** True kalau animasi boleh jalan (pengaturan app + preferensi OS). */
export function useMotionEnabled(): boolean {
  const { prefs } = usePrefs();
  const systemReduced = useReducedMotion();
  const hydrated = useHydrated();
  // Sebelum hidrasi selesai selalu true, supaya HTML server dan render
  // pertama di client identik (preferensi OS/localStorage baru kebaca setelahnya).
  if (!hydrated) return true;
  return prefs.animations && !systemReduced;
}

export const SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.9,
};

const INSTANT: Transition = { duration: 0 };

/** Spring standar Kuroneko; otomatis instan kalau animasi dimatikan. */
export function useSpring(): Transition {
  return useMotionEnabled() ? SPRING : INSTANT;
}