'use client';

import { useSyncExternalStore } from 'react';

export type ReaderWidth = 'narrow' | 'medium' | 'wide' | 'full';
export type ReaderTheme = 'site' | 'light' | 'dark';

export interface ReaderSettings {
  /** Kecepatan auto gulir dalam pixel per detik. */
  autoSpeed: number;
  /** Lebar kolom halaman komik. */
  width: ReaderWidth;
  /** Tema khusus halaman baca. */
  theme: ReaderTheme;
}

export const AUTO_SPEED_MIN = 30;
export const AUTO_SPEED_MAX = 300;
export const AUTO_SPEED_STEP = 10;

export const READER_DEFAULTS: ReaderSettings = {
  autoSpeed: 90,
  width: 'medium',
  theme: 'site',
};

const STORAGE_KEY = 'kuroneko:reader-settings';
const READER_SETTINGS_EVENT = 'kuroneko:reader-settings';

const WIDTHS: ReaderWidth[] = ['narrow', 'medium', 'wide', 'full'];
const THEMES: ReaderTheme[] = ['site', 'light', 'dark'];

function normalizeSpeed(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return READER_DEFAULTS.autoSpeed;
  }
  const stepped = Math.round(value / AUTO_SPEED_STEP) * AUTO_SPEED_STEP;
  return Math.min(AUTO_SPEED_MAX, Math.max(AUTO_SPEED_MIN, stepped));
}

function normalize(parsed: unknown): ReaderSettings {
  if (!parsed || typeof parsed !== 'object') return READER_DEFAULTS;
  const p = parsed as Partial<Record<keyof ReaderSettings, unknown>>;
  return {
    autoSpeed: normalizeSpeed(p.autoSpeed),
    width: WIDTHS.includes(p.width as ReaderWidth)
      ? (p.width as ReaderWidth)
      : READER_DEFAULTS.width,
    theme: THEMES.includes(p.theme as ReaderTheme)
      ? (p.theme as ReaderTheme)
      : READER_DEFAULTS.theme,
  };
}

function readSettings(): ReaderSettings {
  if (typeof window === 'undefined') return READER_DEFAULTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return READER_DEFAULTS;
    return normalize(JSON.parse(raw));
  } catch {
    return READER_DEFAULTS;
  }
}

let cache: ReaderSettings | null = null;

function getSnapshot(): ReaderSettings {
  if (!cache) cache = readSettings();
  return cache;
}

function getServerSnapshot(): ReaderSettings {
  return READER_DEFAULTS;
}

function subscribe(callback: () => void): () => void {
  const onLocal = () => callback();
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key === STORAGE_KEY) {
      cache = readSettings();
      callback();
    }
  };
  window.addEventListener(READER_SETTINGS_EVENT, onLocal);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(READER_SETTINGS_EVENT, onLocal);
    window.removeEventListener('storage', onStorage);
  };
}

export function updateReaderSettings(patch: Partial<ReaderSettings>): void {
  if (typeof window === 'undefined') return;
  cache = normalize({ ...getSnapshot(), ...patch });
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {}
  window.dispatchEvent(new Event(READER_SETTINGS_EVENT));
}

export function resetReaderSettings(): void {
  if (typeof window === 'undefined') return;
  cache = READER_DEFAULTS;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
  window.dispatchEvent(new Event(READER_SETTINGS_EVENT));
}

export function useReaderSettings(): ReaderSettings {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
