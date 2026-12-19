'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { motion, type Variants } from 'motion/react';
import {
  AccountCard,
  PrefSwitches,
  ServerList,
  ThemeSegmented,
} from './profile-sections';
import { useMotionEnabled } from './prefs-provider';
import { SearchIcon } from './bottom-bar-icons';

const EXPLORE_LINKS = [
  { href: '/latest', label: 'Baru masuk' },
  { href: '/popular', label: 'Sering dibaca' },
  { href: '/genre', label: 'Genre' },
  { href: '/type/manga', label: 'Manga' },
  { href: '/type/manhwa', label: 'Manhwa' },
  { href: '/type/manhua', label: 'Manhua' },
];

export function ProfilePanel() {
  const motionOn = useMotionEnabled();

  const { container, item } = useMemo(() => {
    const container: Variants = {
      hidden: {},
      show: {
        transition: motionOn ? { staggerChildren: 0.06 } : { duration: 0 },
      },
    };
    const item: Variants = {
      hidden: motionOn ? { opacity: 0, y: 14 } : { opacity: 1, y: 0 },
      show: {
        opacity: 1,
        y: 0,
        transition: motionOn
          ? { type: 'spring', stiffness: 380, damping: 30 }
          : { duration: 0 },
      },
    };
    return { container, item };
  }, [motionOn]);

  return (
    <motion.div
      className="profile-stack"
      variants={container}
      initial="hidden"
      animate="show"
    >
      <motion.section variants={item}>
        <AccountCard />
      </motion.section>

      <motion.section variants={item} className="bb-group bb-card">
        <h2 className="bb-group-title">Tampilan</h2>
        <ThemeSegmented />
      </motion.section>

      <motion.section variants={item} className="bb-group bb-card">
        <h2 className="bb-group-title">Server</h2>
        <ServerList />
      </motion.section>

      <motion.section variants={item} className="bb-group bb-card">
        <h2 className="bb-group-title">Preferensi</h2>
        <PrefSwitches />
      </motion.section>

      <motion.section variants={item} className="bb-group bb-card">
        <h2 className="bb-group-title">Jelajahi</h2>
        <div className="bb-chips">
          <Link href="/search" className="bb-chip">
            <SearchIcon size={14} />
            Cari
          </Link>
          {EXPLORE_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="bb-chip">
              {l.label}
            </Link>
          ))}
        </div>
      </motion.section>
    </motion.div>
  );
}