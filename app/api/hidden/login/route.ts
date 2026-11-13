import { NextResponse, type NextRequest } from 'next/server';
import {
  HIDDEN_COOKIE,
  HIDDEN_MAX_AGE,
  HIDDEN_SOURCE_ID,
  hiddenToken,
  passwordMatches,
} from '@/lib/hidden-access';
import { rateLimit, getClientIp } from '@/lib/rate-limit';

// ============================================================
// LOGIN SERVER HIDDEN
// POST /api/hidden/login  { password: string }
// ============================================================
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = rateLimit({ key: `hidden-login:${ip}`, limit: 6, windowMs: 60_000 });

  if (!limit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: {
          message: 'Terlalu banyak percobaan. Coba lagi sebentar.',
          code: 'RATE_LIMITED',
        },
      },
      { status: 429, headers: { 'Retry-After': String(Math.ceil((limit.resetAt - Date.now()) / 1000)) } }
    );
  }

  let password = '';
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body?.password === 'string' ? body.password : '';
  } catch {
    password = '';
  }

  if (!passwordMatches(password)) {
    return NextResponse.json(
      {
        success: false,
        error: { message: 'Password salah.', code: 'INVALID_PASSWORD' },
      },
      { status: 401 }
    );
  }

  const response = NextResponse.json({ success: true, source: HIDDEN_SOURCE_ID });
  const secure = process.env.NODE_ENV === 'production';

  // Token akses (HttpOnly — tidak bisa dibaca/dipalsukan JS browser)
  response.cookies.set(HIDDEN_COOKIE, hiddenToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: HIDDEN_MAX_AGE,
  });

  // Preferensi sumber (dibaca server component & client picker)
  response.cookies.set('kuroneko-source', HIDDEN_SOURCE_ID, {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });

  return response;
}

/** Logout dari server hidden (hapus token + balik ke Komiku). */
export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(HIDDEN_COOKIE, '', { path: '/', maxAge: 0 });
  response.cookies.set('kuroneko-source', 'komiku', {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
