'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from './auth-provider';
import { useMotionEnabled, usePrefs, useSpring } from './prefs-provider';
import { Avatar } from './avatar';
import { useHydrated } from './use-hydrated';
import {
  BookmarkIcon,
  CompassIcon,
  HistoryIcon,
  HomeIcon,
  UserIcon,
} from './bottom-bar-icons';

const MotionLink = motion.create(Link);

type TabKey = 'home' | 'explore' | 'history' | 'bookmark' | 'profile';

const startsWithRoute = (pathname: string, prefixes: string[]) =>
  prefixes.some((p) => pathname === p || pathname.startsWith(p + '/'));

function routeToTab(pathname: string): TabKey | null {
  if (pathname === '/' || startsWithRoute(pathname, ['/latest', '/popular', '/komik'])) {
    return 'home';
  }
  if (startsWithRoute(pathname, ['/jelajah', '/genre', '/type', '/search'])) {
    return 'explore';
  }
  if (pathname === '/riwayat') return 'history';
  if (pathname === '/bookmark') return 'bookmark';
  if (pathname === '/profil') return 'profile';
  return null;
}

const TABS = [
  { key: 'home', href: '/', label: 'Beranda', Icon: HomeIcon },
  { key: 'explore', href: '/jelajah', label: 'Jelajah', Icon: CompassIcon },
  { key: 'history', href: '/riwayat', label: 'Riwayat', Icon: HistoryIcon },
  { key: 'bookmark', href: '/bookmark', label: 'Bookmark', Icon: BookmarkIcon },
] as const;

export function BottomBar() {
  const pathname = usePathname();
  const { prefs } = usePrefs();
  const motionOn = useMotionEnabled();
  const spring = useSpring();
  const { status, user } = useAuth();
  const hydrated = useHydrated();

  const [scrolledAway, setScrolledAway] = useState(false);

  // Reader punya navigasi sendiri — bar disembunyikan di sana.
  const isReader = pathname.startsWith('/baca/');

  // Munculkan bar lagi setiap pindah halaman.
  useEffect(() => {
    setScrolledAway(false);
  }, [pathname]);

  // Auto-hide: turun = sembunyi, naik = muncul.
  useEffect(() => {
    if (!prefs.autoHideBar) {
      setScrolledAway(false);
      return;
    }
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - last;
      if (Math.abs(delta) < 8) return;
      // Loncatan besar = restore scroll / anchor, bukan gerakan user.
      if (Math.abs(delta) > 400) {
        last = y;
        return;
      }
      setScrolledAway(delta > 0 && y > 120);
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [prefs.autoHideBar]);

  const routeTab = routeToTab(pathname);
  const activeTab: TabKey | null = routeTab;
  const hidden = scrolledAway;

  const bounce = motionOn
    ? { duration: 0.45, ease: 'easeOut' as const }
    : { duration: 0 };

  return (
    <>
      <AnimatePresence>
        {!isReader && (
          <motion.nav
            key="bottom-bar"
            className="bb-bar"
            aria-label="Navigasi utama"
            initial={false}
            animate={{ y: hidden ? 130 : 0, opacity: 1 }}
            exit={{ y: 120, opacity: 0 }}
            transition={spring}
          >
            {TABS.map(({ key, href, label, Icon }) => {
              const active = activeTab === key;
              return (
                <MotionLink
                  key={key}
                  href={href}
                  layout
                  transition={spring}
                  className={`bb-item ${active ? 'is-active' : ''}`}
                  aria-current={routeTab === key ? 'page' : undefined}
                  aria-label={label}
                >
                  {active && (
                    <motion.span
                      layoutId="bb-pill"
                      className="bb-pill"
                      transition={spring}
                    />
                  )}
                  <motion.span
                    layout="position"
                    className="bb-icon"
                    animate={active ? { scale: [0.78, 1.16, 1] } : { scale: 1 }}
                    transition={active ? bounce : spring}
                  >
                    <Icon />
                  </motion.span>
                  <AnimatePresence initial={false}>
                    {active && (
                      <motion.span
                        key="label"
                        className="bb-label"
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -6 }}
                        transition={spring}
                      >
                        {label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </MotionLink>
              );
            })}

            <MotionLink
              href="/profil"
              layout
              transition={spring}
              className={`bb-item ${activeTab === 'profile' ? 'is-active' : ''}`}
              aria-current={routeTab === 'profile' ? 'page' : undefined}
              aria-label="Profil"
            >
              {activeTab === 'profile' && (
                <motion.span
                  layoutId="bb-pill"
                  className="bb-pill"
                  transition={spring}
                />
              )}
              <motion.span
                layout="position"
                className="bb-icon"
                animate={
                  activeTab === 'profile' ? { scale: [0.78, 1.16, 1] } : { scale: 1 }
                }
                transition={activeTab === 'profile' ? bounce : spring}
              >
                {hydrated && (status === 'authed' || status === 'guest') ? (
                  <span
                    className={`bb-avatar-ring ${status === 'authed' ? 'is-authed' : ''}`}
                  >
                    <Avatar user={user} size={24} />
                  </span>
                ) : (
                  <UserIcon />
                )}
              </motion.span>
              <AnimatePresence initial={false}>
                {activeTab === 'profile' && (
                  <motion.span
                    key="label"
                    className="bb-label"
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={spring}
                  >
                    Profil
                  </motion.span>
                )}
              </AnimatePresence>
            </MotionLink>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}