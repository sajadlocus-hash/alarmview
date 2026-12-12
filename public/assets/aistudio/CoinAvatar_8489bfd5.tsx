import { useState } from 'react';

interface CoinAvatarProps {
  code: string;
  name: string;
  src: string | null;
  color?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

export function CoinAvatar({ code, name, src, color, size = 'md' }: CoinAvatarProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-11 h-11 text-sm'
      : size === 'sm'
        ? 'w-7 h-7 text-[10px]'
        : 'w-8 h-8 text-xs';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${name} (${code}) logo`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${dims} rounded-full object-contain shrink-0 bg-slate-900/60 ring-1 ring-white/10`}
      />
    );
  }

  const fallbackBg = color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#28354d';

  return (
    <div
      aria-label={`${name} (${code})`}
      style={{ backgroundColor: fallbackBg }}
      className={`${dims} rounded-full shrink-0 flex items-center justify-center font-semibold text-white/95 ring-1 ring-white/15 select-none`}
    >
      {code.slice(0, 3).toUpperCase()}
    </div>
  );
}
