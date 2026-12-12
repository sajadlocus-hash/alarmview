import { Send } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { getCoinColorStyle } from '../lib/coinColors';

interface CoinBadgeProps {
  baseAsset: string;
  size?: 'xs' | 'sm' | 'md';
}

function CoinBadge({ baseAsset, size = 'sm' }: CoinBadgeProps) {
  const clean = baseAsset.toUpperCase().replace(/USDT$/, '').replace(/[^A-Z0-9]/g, '');
  const style = getCoinColorStyle(clean);
  const label = clean.slice(0, 3);
  const isSystem = clean === 'TELEGRAM' || clean === 'SYSTEM' || !clean;

  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [clean]);

  const sizeClass =
    size === 'md'
      ? 'w-9 h-9 text-[11px]'
      : size === 'xs'
        ? 'w-5 h-5 text-[8px]'
        : 'w-[30px] h-[30px] text-[10px]';

  if (isSystem) {
    return (
      <span
        aria-hidden="true"
        dir="ltr"
        className={`relative inline-flex items-center justify-center shrink-0 rounded-full overflow-hidden select-none bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 shadow-[0_2px_10px_rgba(41,98,255,0.45)] ring-1 ring-white/40 dark:ring-sky-300/40 ${sizeClass}`}
      >
        <Send className={size === 'md' ? 'w-4 h-4 text-white relative z-10' : size === 'xs' ? 'w-2.5 h-2.5 text-white relative z-10' : 'w-3.5 h-3.5 text-white relative z-10'} />
        <span className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/40 via-transparent to-black/25" />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      dir="ltr"
      className={`relative inline-flex items-center justify-center shrink-0 rounded-full overflow-hidden select-none bg-gradient-to-br ring-1 ${style.orbGradient} ${style.orbGlow} ${style.orbRing} ${sizeClass}`}
    >
      {!imgFailed ? (
        <img
          src={`/api/market/coin-icon/${encodeURIComponent(clean)}`}
          alt={clean}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="relative z-10 w-[86%] h-[86%] rounded-full object-cover shadow-inner"
        />
      ) : (
        <span className="relative z-10 font-display font-extrabold tracking-tight text-white drop-shadow-sm">
          {label}
        </span>
      )}
      <span className="pointer-events-none absolute inset-0 z-20 rounded-full bg-gradient-to-b from-white/35 via-transparent to-black/25 ring-1 ring-inset ring-white/35" />
    </span>
  );
}

export default memo(CoinBadge);
