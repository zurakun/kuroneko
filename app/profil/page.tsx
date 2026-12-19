import type { Metadata } from 'next';
import { ProfilePanel } from '@/components/profile-panel';

export const metadata: Metadata = {
  title: 'Profil',
  description: 'Akun dan pengaturan Kuroneko.',
};

export default function ProfilPage() {
  return (
    <main className="container-page py-8 md:py-12">
      <div className="profile-page">
        <header className="mb-8">
          <h1
            className="section-title"
            style={{ fontSize: 'var(--text-3xl)' }}
          >
            Profil
          </h1>
          <p
            className="text-[var(--muted)] mt-2"
            style={{ fontSize: 'var(--text-base)' }}
          >
            Masuk, atur tampilan, server, dan preferensi baca.
          </p>
        </header>

        <ProfilePanel />
      </div>
    </main>
  );
}