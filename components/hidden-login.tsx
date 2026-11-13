'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { setSourceClient } from '@/lib/source-cookie-client';

interface HiddenLoginProps {
  authorized: boolean;
}

export function HiddenLogin({ authorized }: HiddenLoginProps) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sudah punya token → langsung aktifkan server hidden lalu buka beranda.
  useEffect(() => {
    if (!authorized) return;
    setSourceClient('manhwadesu');
    const timer = window.setTimeout(() => {
      window.location.replace('/');
    }, 400);
    return () => window.clearTimeout(timer);
  }, [authorized]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || loading) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/hidden/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setError(data?.error?.message || 'Password salah.');
        setLoading(false);
        return;
      }

      setSourceClient('manhwadesu');
      window.location.replace('/');
    } catch {
      setError('Gagal menghubungi server. Coba lagi.');
      setLoading(false);
    }
  };

  if (authorized) {
    return (
      <div className="hidden-login">
        <p className="caps text-[var(--muted)]">Server Hidden</p>
        <h1 className="hidden-login-title">Membuka server…</h1>
        <p className="hidden-login-text">
          Akses terverifikasi. Mengalihkan ke beranda dengan server hidden.
        </p>
      </div>
    );
  }

  return (
    <div className="hidden-login">
      <p className="caps text-[var(--muted)]">Server Hidden</p>
      <h1 className="hidden-login-title">Akses terbatas 🔒</h1>
      <p className="hidden-login-text">
        Server ini tidak tersedia untuk umum. Masukkan password untuk
        melanjutkan.
      </p>

      <form className="hidden-login-form" onSubmit={handleSubmit}>
        <label className="hidden-login-label" htmlFor="hidden-password">
          Password
        </label>
        <input
          id="hidden-password"
          className="hidden-login-input"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Masukkan password"
          aria-invalid={error ? 'true' : 'false'}
        />

        {error && (
          <p className="hidden-login-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="btn btn-primary hidden-login-submit"
          disabled={loading || !password}
        >
          {loading ? 'Memeriksa…' : 'Masuk'}
        </button>
      </form>

      <Link href="/" className="hidden-login-back">
        ← Balik ke server publik
      </Link>
    </div>
  );
}
