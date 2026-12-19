import { Agent, ProxyAgent, fetch as undiciFetch, type Dispatcher } from 'undici';

// ============================================================
// DISPATCHER UPSTREAM (scraper)
// ------------------------------------------------------------
// - Paksa IPv4: sebagian host serverless tidak punya egress IPv6.
// - Opsional lewat proxy: set SCRAPER_PROXY_URL (mis. proxy Indonesia)
//   kalau upstream memblokir IP datacenter (Vercel).
// ============================================================
let cachedDispatcher: Dispatcher | null = null;
let cachedProxy: string | null | undefined;

function resolveProxy(): string | null {
  const raw = process.env.SCRAPER_PROXY_URL || process.env.UPSTREAM_PROXY_URL || '';
  return raw.trim() || null;
}

export function getUpstreamDispatcher(): Dispatcher {
  const proxy = resolveProxy();
  if (cachedDispatcher && cachedProxy === proxy) return cachedDispatcher;

  cachedProxy = proxy;
  cachedDispatcher = proxy
    ? new ProxyAgent(proxy)
    : new Agent({
        connect: {
          timeout: 20_000,
          family: 4,
        } as any,
        headersTimeout: 25_000,
        bodyTimeout: 30_000,
        keepAliveTimeout: 30_000,
        keepAliveMaxTimeout: 60_000,
      });

  return cachedDispatcher;
}

export async function upstreamFetch(
  url: string,
  init: Record<string, unknown> = {}
): Promise<Response> {
  const res = await undiciFetch(url, {
    ...init,
    dispatcher: getUpstreamDispatcher(),
  } as any);
  return res as unknown as Response;
}

// Gateway baca (r.jina.ai) untuk upstream yang memblokir IP datacenter.
// Dipakai hanya sebagai fallback saat request langsung ditolak.
export async function fetchViaReader(
  url: string,
  format: 'html' | 'text' = 'html'
): Promise<string | null> {
  try {
    const res = await upstreamFetch(`https://r.jina.ai/${url}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/plain,*/*',
        'X-Return-Format': format,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.length < 32) return null;
    const head = text.slice(0, 2500);
    if (
      /Just a moment|challenge-platform|Attention Required|403 Forbidden|cf-mitigated/i.test(
        head
      )
    ) {
      return null;
    }
    return text;
  } catch {
    return null;
  }
}
