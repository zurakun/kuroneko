import Script from 'next/script';

// ============================================================
// GOOGLE ANALYTICS 4 (gtag.js)
// ------------------------------------------------------------
// Dipasang di root layout → otomatis aktif di SEMUA halaman
// (beranda, latest, popular, genre, detail, reader, search, riwayat).
//
// Catatan:
//   - ID bisa dioverride lewat env NEXT_PUBLIC_GA_ID.
//   - Matikan sementara (mis. di localhost) dengan NEXT_PUBLIC_GA_DISABLED=1.
//   - Navigasi antar halaman (client-side) sudah dilacak otomatis oleh
//     Enhanced Measurement GA4 ("page changes based on browser history"),
//     jadi tidak perlu page_view manual (biar tidak dobel hitung).
//   - CSP di next.config.ts sudah mengizinkan googletagmanager.com,
//     google-analytics.com, dan *.google-analytics.com.
// ============================================================
const GA_ID = process.env.NEXT_PUBLIC_GA_ID || 'G-FT2RTWR61X';
const GA_DISABLED = process.env.NEXT_PUBLIC_GA_DISABLED === '1';

export function GoogleAnalytics() {
  if (GA_DISABLED || !GA_ID) return null;

  return (
    <>
      <Script
        id="ga-loader"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_ID}');
        `}
      </Script>
    </>
  );
}
