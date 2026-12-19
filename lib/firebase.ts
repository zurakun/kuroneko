// VERSI SEMENTARA (tanpa Firebase).
// Tidak meng-import paket 'firebase' sama sekali, jadi project bisa jalan
// walau firebase belum di-install. Tombol "Masuk dengan Google" otomatis
// nonaktif; mode Tamu tetap jalan.
//
// Nanti kalau mau aktifin login: ganti file ini dengan lib/firebase.ts
// versi asli, jalankan `npm install firebase`, lalu isi .env.local.

interface FbUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export const isFirebaseConfigured = false;

export interface FirebaseAuthBundle {
  auth: unknown;
  mod: {
    onAuthStateChanged(
      auth: unknown,
      next: (user: FbUser | null) => void,
      error?: () => void
    ): () => void;
    GoogleAuthProvider: new () => {
      setCustomParameters(params: Record<string, string>): void;
    };
    signInWithPopup(auth: unknown, provider: unknown): Promise<unknown>;
    signOut(auth: unknown): Promise<void>;
  };
}

export function peekFirebaseAuth(): FirebaseAuthBundle | null {
  return null;
}

export async function loadFirebaseAuth(): Promise<FirebaseAuthBundle> {
  throw new Error('Firebase belum diaktifkan');
}