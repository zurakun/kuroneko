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
