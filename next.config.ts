import type { NextConfig } from 'next';

// ============================================================
// SECURITY HEADERS
// ============================================================
const isProd = process.env.NODE_ENV === 'production';

// CSP — mode permissive buat development, perketat nanti di production
const cspDirectives = [
  "default-src 'self'",
  // Tambahin manifest-src buat Vercel preview & PWA
  "manifest-src 'self' https://vercel.com https://*.vercel.app",
  
  // Script dari self, inline (Next.js), Google Analytics, dan Vercel Live
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.google-analytics.com https://vercel.live https://apis.google.com",
  
  // Style dari self, inline (Tailwind), dan Google Fonts
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  
  // Gambar dari self, data, blob, https apapun, dan Google Analytics pixel
  "img-src 'self' data: blob: https: https://www.google-analytics.com https://www.googletagmanager.com",
  
  // Font dari self, data, Google Fonts
  "font-src 'self' data: https://fonts.gstatic.com https://fonts.googleapis.com",
  
  // Koneksi API ke Komiku, WebSocket (dev), Google Analytics, dan Vercel Live
  "connect-src 'self' https://komiku.online ws: wss: https://fonts.googleapis.com https://fonts.gstatic.com https://www.google-analytics.com https://analytics.google.com https://*.google-analytics.com https://*.analytics.google.com https://vercel.live https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com",

  // Login Firebase (popup Google) butuh iframe dari domain auth Firebase
  "frame-src 'self' https://*.firebaseapp.com https://*.web.app https://accounts.google.com",
  
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join('; ');

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: cspDirectives,
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value:
      'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
  // HSTS — cuma di production (butuh HTTPS)
  ...(isProd
    ? [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=31536000; includeSubDomains; preload',
        },
      ]
    : []),
];

// ============================================================
// NEXT CONFIG
// ============================================================
const nextConfig: NextConfig = {
  // Kunci root ke folder project supaya watcher tidak menyisir seluruh drive
  // (penyebab warning Watchpack EINVAL: 'E:\\pagefile.sys' di Windows).
  turbopack: {
    root: process.cwd(),
  },

  // Sembunyiin "X-Powered-By: Next.js"
  poweredByHeader: false,

  // Compress response (gzip)
  compress: true,

  // React strict mode (development)
  reactStrictMode: false,

  // ============================================================
  // DEV ORIGINS
  // ------------------------------------------------------------
  // Next dev memblokir resource dev (/_next/hmr) dari origin selain
  // "localhost". Kalau situs dibuka lewat 127.0.0.1 atau IP LAN, HMR
  // ikut diblokir dan React TIDAK ter-hidrasi sama sekali — akibatnya
  // semua tombol client (menu hamburger, toggle tema, pilihan server)
  // kelihatan "tidak berfungsi". Daftarkan semua origin yang dipakai.
  // ============================================================
  allowedDevOrigins: [
    'localhost',
    '127.0.0.1',
    '10.159.122.107',
    '10.200.5.107',
  ],

  // Header rules
  async headers() {
    return [
      {
        // Semua route
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        // API image-proxy: cache di CDN/browser
        source: '/api/image-proxy',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, s-maxage=86400, immutable',
          },
        ],
      },
    ];
  },
};

export default nextConfig;