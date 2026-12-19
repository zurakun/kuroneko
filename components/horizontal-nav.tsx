'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useMotionEnabled, useSpring } from './prefs-provider';

export interface HorizontalNavItem {
  id: string;
  label: string;
  href: string;
  /** Titik kecil penanda (mis. hari ini). */
  dot?: boolean;
}

interface HorizontalNavProps {
  items: HorizontalNavItem[];
  activeId: string;
  /** Harus unik per baris nav (dipakai animasi pill). */
  layoutId: string;
  label: string;
  variant?: 'primary' | 'secondary';
}

// Navigasi kategori horizontal: bisa di-scroll ke samping, item aktif
// otomatis dipusatkan, pill penanda bergeser dengan animasi spring.
export function HorizontalNav({
  items,
  activeId,
  layoutId,
  label,
  variant = 'primary',
}: HorizontalNavProps) {
  const spring = useSpring();
  const motionOn = useMotionEnabled();
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const active = scroller?.querySelector<HTMLElement>('.is-active');
    if (!scroller || !active) return;
    const left = active.offsetLeft - (scroller.clientWidth - active.offsetWidth) / 2;
    scroller.scrollTo({ left: Math.max(0, left), behavior: motionOn ? 'smooth' : 'auto' });
  }, [activeId, motionOn]);

  return (
    <nav className={`hnav hnav-${variant}`} aria-label={label}>
      <div className="hnav-scroll" ref={scrollerRef}>
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <Link
              key={item.id}
              href={item.href}
              scroll={false}
              className={`hnav-item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  className="hnav-pill"
                  transition={spring}
                />
              )}
              <span className="hnav-label">
                {item.label}
                {item.dot && <span className="hnav-dot" aria-label="hari ini" />}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}