'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * false saat render server DAN saat hidrasi pertama di client, lalu true.
 * Dipakai supaya UI yang bergantung pada data browser (localStorage, login)
 * baru ditampilkan setelah hidrasi — mencegah "Hydration failed".
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}