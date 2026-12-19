'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  isFirebaseConfigured,
  loadFirebaseAuth,
  peekFirebaseAuth,
} from '@/lib/firebase';

// ============================================================
// AUTH (Firebase + mode Tamu)
// ------------------------------------------------------------
// - authed : login Google lewat Firebase
// - guest  : mode tamu, murni lokal (flag di localStorage), tanpa server
// - anon   : belum memilih apa-apa
// Sistem riwayat/cookie/server yang ada TIDAK disentuh sama sekali.
// ============================================================
const GUEST_KEY = 'kuroneko:guest';

export type AuthStatus = 'loading' | 'authed' | 'guest' | 'anon';

export interface AuthUser {
  uid: string;
  name: string | null;
  email: string | null;
  photo: string | null;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  firebaseReady: boolean;
  busy: boolean;
  error: string | null;
  clearError: () => void;
  signInWithGoogle: () => Promise<void>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readGuest(): boolean {
  try {
    return window.localStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

function writeGuest(on: boolean) {
  try {
    if (on) window.localStorage.setItem(GUEST_KEY, '1');
    else window.localStorage.removeItem(GUEST_KEY);
  } catch {}
}

function describeError(code: string | undefined): string | null {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return null; // user menutup sendiri — bukan error
    case 'auth/popup-blocked':
      return 'Popup login diblokir browser. Izinkan popup lalu coba lagi.';
    case 'auth/unauthorized-domain':
      return 'Domain ini belum didaftarkan di Firebase (Authentication → Settings → Authorized domains).';
    case 'auth/network-request-failed':
      return 'Koneksi bermasalah. Cek internet lalu coba lagi.';
    case 'auth/operation-not-allowed':
      return 'Login Google belum diaktifkan di Firebase Console.';
    default:
      return 'Gagal masuk. Coba lagi sebentar.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsGuest(readGuest());

    if (!isFirebaseConfigured) {
      setReady(true);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      try {
        const { auth, mod } = await loadFirebaseAuth();
        if (cancelled) return;
        unsubscribe = mod.onAuthStateChanged(
          auth,
          (u) => {
            setUser(
              u
                ? {
                    uid: u.uid,
                    name: u.displayName,
                    email: u.email,
                    photo: u.photoURL,
                  }
                : null
            );
            setReady(true);
          },
          () => setReady(true)
        );
      } catch {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured) return;
    setError(null);
    setBusy(true);
    try {
      const fb = peekFirebaseAuth() ?? (await loadFirebaseAuth());
      const provider = new fb.mod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await fb.mod.signInWithPopup(fb.auth, provider);
      writeGuest(false);
      setIsGuest(false);
    } catch (err) {
      setError(describeError((err as { code?: string })?.code));
    } finally {
      setBusy(false);
    }
  }, []);

  const continueAsGuest = useCallback(() => {
    writeGuest(true);
    setIsGuest(true);
    setError(null);
  }, []);

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      const fb = peekFirebaseAuth();
      if (fb) await fb.mod.signOut(fb.auth);
    } catch {
      setError('Gagal keluar. Coba lagi.');
    } finally {
      writeGuest(false);
      setIsGuest(false);
      setBusy(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const status: AuthStatus = !ready
      ? 'loading'
      : user
        ? 'authed'
        : isGuest
          ? 'guest'
          : 'anon';
    return {
      status,
      user,
      firebaseReady: isFirebaseConfigured,
      busy,
      error,
      clearError: () => setError(null),
      signInWithGoogle,
      continueAsGuest,
      signOut,
    };
  }, [ready, user, isGuest, busy, error, signInWithGoogle, continueAsGuest, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      status: 'anon',
      user: null,
      firebaseReady: false,
      busy: false,
      error: null,
      clearError: () => {},
      signInWithGoogle: async () => {},
      continueAsGuest: () => {},
      signOut: async () => {},
    };
  }
  return ctx;
}
