import { NextResponse, type NextRequest } from 'next/server';
import { withErrorHandler, fail, rateLimited } from '@/lib/api-response';
import { rateLimit, getClientIp } from '@/lib/rate-limit';
import { getSource } from '@/lib/sources';
import { parsePage } from '@/lib/validate';
import { isHiddenSourceBlocked } from '@/lib/hidden-access';
import type { SourceId } from '@/lib/sources/types';

export const maxDuration = 60;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const ip = getClientIp(request);
  const limit = rateLimit({ key: `genre:${ip}`, limit: 60, windowMs: 60_000 });
  if (!limit.allowed) return rateLimited(limit.resetAt);

  const { slug } = await params;
  const sourceId = (request.nextUrl.searchParams.get('source') || 'komiku') as SourceId;
  const page = parsePage(request.nextUrl.searchParams.get('page'));

  if (isHiddenSourceBlocked(request, sourceId)) {
    return fail('Sumber tidak ditemukan', 'NOT_FOUND', 404);
  }

  if (!slug) return fail('Genre nggak valid', 'BAD_REQUEST', 400);

  const result = await withErrorHandler(async () => {
    const source = getSource(sourceId);
    return await source.getByGenre(slug, { page });
  });

  if (result instanceof NextResponse) {
    result.headers.set('X-Source', sourceId);
  }
  return result;
}
