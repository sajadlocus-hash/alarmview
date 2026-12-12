import { useId } from 'react';
import type { AppLanguage } from '../../../shared/types';

interface MiniSparklineProps {
  points?: number[];
  width?: number;
  height?: number;
  strokeColor?: string;
  showArea?: boolean;
  lang?: AppLanguage;
}

export function MiniSparkline({
  points,
  width = 112,
  height = 34,
  strokeColor = '#3fd2b6',
  showArea = true,
  lang = 'en',
}: MiniSparklineProps) {
  const gradId = useId();

  if (!points || points.length < 2) {
    return (
      <div
        className="flex items-center justify-end text-[11px] text-slate-500 font-mono-tabular"
        style={{ width, height }}
      >
        —
      </div>
    );
  }

  let min = Infinity;
  let max = -Infinity;
  for (const val of points) {
    if (val < min) min = val;
    if (val > max) max = val;
  }

  const range = max - min;
  const padY = 3;
  const usableH = height - padY * 2;
  const stepX = width / (points.length - 1);

  const coords = points.map((val, idx) => {
    const x = idx * stepX;
    const y = range === 0 ? height - padY : padY + usableH - ((val - min) / range) * usableH;
    return { x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L${width.toFixed(1)},${height.toFixed(1)} L0,${height.toFixed(1)} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible block ml-auto"
      aria-label={lang === 'fa' ? 'نمودار روند قیمت' : 'Price trend'}
    >
      {showArea && (
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
          </linearGradient>
        </defs>
      )}
      {showArea && <path d={areaPath} fill={`url(#${gradId})`} />}
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
