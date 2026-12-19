'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMotionEnabled } from './prefs-provider';

export interface HeroItem {
  href: string;
  title: string;
  /** URL cover (sudah lewat image-proxy). */
  cover: string;
  label?: string;
  meta?: string;
}

const AUTOPLAY_MS = 5000;
const PAUSE_AFTER_TOUCH_MS = 8000;

// Banner komik populer peringkat 1-3: geser ke samping (scroll-snap),
// titik indikator memanjang pada slide aktif, dan berganti otomatis.
export function PopularHero({ items }: { items: HeroItem[] }) {
  const motionOn = useMotionEnabled();
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const pausedUntil = useRef(0);
  const visibleRef = useRef(true);
  const hoverRef = useRef(false);
  const count = items.length;

  const goTo = useCallback(
    (i: number) => {
      const track = trackRef.current;
      const slide = track?.children[i] as HTMLElement | undefined;
      if (!track || !slide) return;
      track.scrollTo({
        left: slide.offsetLeft,
        behavior: motionOn ? 'smooth' : 'auto',
      });
    },
    [motionOn]
  );

  const pause = useCallback(() => {
    pausedUntil.current = Date.now() + PAUSE_AFTER_TOUCH_MS;
  }, []);

  // Sinkronkan titik indikator dengan posisi scroll.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let raf = 0;

    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let best = 0;
        let bestDistance = Infinity;
        for (let i = 0; i < track.children.length; i++) {
          const el = track.children[i] as HTMLElement;
          const distance = Math.abs(el.offsetLeft - track.scrollLeft);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = i;
          }
        }
        indexRef.current = best;
        setIndex(best);
      });
    };

    track.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      track.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Ganti slide otomatis hanya saat banner terlihat.
  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry.isIntersecting;
      },
      { threshold: 0.4 }
    );
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  // Autoplay SELALU jalan. Kalau animasi dimatikan (setelan OS / aplikasi),
  // slide berpindah instan, bukan menggeser halus.
  useEffect(() => {
    if (count < 2) return;
    const id = window.setInterval(() => {
      if (document.hidden || !visibleRef.current) return;
      if (hoverRef.current) return;
      if (Date.now() < pausedUntil.current) return;
      goTo((indexRef.current + 1) % count);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(id);
  }, [count, goTo]);

  if (count === 0) return null;

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label="Komik populer"
    >
      <div
        className="hero-track"
        ref={trackRef}
        onPointerDown={pause}
        onWheel={pause}
        onMouseEnter={() => {
          hoverRef.current = true;
        }}
        onMouseLeave={() => {
          hoverRef.current = false;
        }}
      >
        {items.map((item, i) => (
          <Link
            key={item.href}
            href={item.href}
            className="hero-slide"
            data-rank={`#${i + 1}`}
            aria-label={`Peringkat ${i + 1}: ${item.title}`}
          >
            {item.cover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="hero-bg"
                src={item.cover}
                alt=""
                aria-hidden="true"
                loading={i === 0 ? 'eager' : 'lazy'}
                decoding="async"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            )}
            <span className="hero-shade" aria-hidden="true" />

            <div className="hero-body">
              {item.cover && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="hero-cover"
                  src={item.cover}
                  alt={item.title}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <div className="hero-info">
                <span className="hero-rank">#{i + 1}</span>
                <h2 className="hero-title">{item.title}</h2>
                {(item.label || item.meta) && (
                  <span className="hero-meta">
                    {[item.label, item.meta].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span className="hero-cta">
                  Baca sekarang
                  <span aria-hidden="true">→</span>
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {count > 1 && (
        <div className="hero-dots" role="tablist" aria-label="Pilih slide">
          {items.map((item, i) => (
            <button
              key={item.href}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Slide ${i + 1}`}
              className={`hero-dot ${i === index ? 'is-active' : ''}`}
              onClick={() => {
                pause();
                goTo(i);
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}