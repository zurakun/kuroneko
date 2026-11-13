import type { Metadata } from 'next';
import { HiddenLogin } from '@/components/hidden-login';
import { hasHiddenAccess } from '@/lib/hidden-access';

export const metadata: Metadata = {
  title: 'Akses Terbatas',
  description: 'Halaman akses server khusus.',
  robots: { index: false, follow: false },
};

// Halaman ini tidak boleh di-cache: hasilnya bergantung cookie login.
export const dynamic = 'force-dynamic';

export default async function HiddenPage() {
  const authorized = await hasHiddenAccess();

  return (
    <main className="container-page py-16 md:py-20">
      <HiddenLogin authorized={authorized} />
    </main>
  );
}
