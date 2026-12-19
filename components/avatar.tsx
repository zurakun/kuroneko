'use client';

import { UserIcon } from './bottom-bar-icons';
import type { AuthUser } from './auth-provider';

function initialsOf(user: AuthUser): string {
  const source = user.name?.trim() || user.email?.trim() || '';
  if (!source) return '';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export function Avatar({
  user,
  size = 28,
}: {
  user: AuthUser | null;
  size?: number;
}) {
  const style = { width: size, height: size };

  if (user?.photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.photo}
        alt=""
        className="bb-avatar"
        style={style}
        referrerPolicy="no-referrer"
      />
    );
  }

  const initials = user ? initialsOf(user) : '';
  return (
    <span
      className="bb-avatar bb-avatar-fallback"
      style={{ ...style, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {initials || <UserIcon size={Math.round(size * 0.62)} />}
    </span>
  );
}
