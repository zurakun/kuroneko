import 'server-only';
import { cookies } from 'next/headers';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

// ============================================================
// AKSES SERVER HIDDEN (Manhwadesu)
// ------------------------------------------------------------
// Server "manhwadesu" tidak muncul di menu server publik dan hanya
// bisa dipakai kalau:
//   1. Tahu URL rahasianya  → /hidden  (atau /?server=manhwadesu)
//   2. Login dengan password → POST /api/hidden/login
//
// Password & secret diambil dari env:
//   HIDDEN_SERVER_PASSWORD   (default: manhwadesu)
//   HIDDEN_ACCESS_SECRET     (default: secret internal)
//
// Setelah login, server menyetel cookie HttpOnly berisi token HMAC
// yang tidak bisa dipalsukan dari browser.
// ============================================================
export const HIDDEN_SOURCE_ID = 'manhwadesu';
export const HIDDEN_COOKIE = 'kuroneko-hidden';
export const HIDDEN_MAX_AGE = 60 * 60 * 24 * 30; // 30 hari

function accessSecret(): string {
  return process.env.HIDDEN_ACCESS_SECRET || 'kuroneko-hidden-v1';
}

function password(): string {
  return process.env.HIDDEN_SERVER_PASSWORD || 'manhwadesu';
}

/** Token cookie = HMAC(secret, "manhwadesu:v1"). */
export function hiddenToken(): string {
  return createHmac('sha256', accessSecret())
    .update(`${HIDDEN_SOURCE_ID}:v1`)
    .digest('hex');
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Perbandingan constant-time (panjang selalu sama karena di-hash). */
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

export function passwordMatches(input: string): boolean {
  if (typeof input !== 'string' || input.length === 0) return false;
  return safeEqual(input, password());
}

export function tokenMatches(token: string | null | undefined): boolean {
  if (!token) return false;
  return safeEqual(token, hiddenToken());
}

/** Dipakai di server component / page. */
export async function hasHiddenAccess(): Promise<boolean> {
  try {
    const store = await cookies();
    return tokenMatches(store.get(HIDDEN_COOKIE)?.value);
  } catch {
    return false;
  }
}

/** Dipakai di route handler (API). */
export function hasHiddenAccessFromRequest(request: NextRequest): boolean {
  return tokenMatches(request.cookies.get(HIDDEN_COOKIE)?.value);
}

/** True kalau request minta sumber hidden tapi belum login. */
export function isHiddenSourceBlocked(
  request: NextRequest,
  sourceId: string
): boolean {
  return sourceId === HIDDEN_SOURCE_ID && !hasHiddenAccessFromRequest(request);
}
