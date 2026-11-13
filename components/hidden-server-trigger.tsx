'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';

// ============================================================
// PEMICU SERVER HIDDEN
// ------------------------------------------------------------
// Kalau ada yang membuka /?server=manhwadesu (URL rahasia), arahkan
// ke halaman login /hidden. Cookie TIDAK lagi diset dari browser —
// akses hanya diberikan setelah password diverifikasi server.
// ============================================================
export function HiddenServerTrigger() {
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    if (searchParams.get('server') !== 'manhwadesu') return;
    router.replace('/hidden');
  }, [searchParams, router]);

  return null;
}
