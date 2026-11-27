import { useId } from 'react';

/**
 * Precision geometric GravityHub emblem with dual-stop metallic fill and crisp top-rim specular edge.
 * Uses React `useId()` so duplicate responsive mounts never collide on gradient IDs.
 */
export function BrandMark({ size = 20, subtle = false }: { size?: number; subtle?: boolean }) {
  const uid = useId();
  const fillId = `gh-brand-fill-${uid}`;
  const rimId = `gh-brand-rim-${uid}`;
  const d =
    'M24 7.5C20.2 7.5 17.8 11.4 15.1 18.8L8.2 38.2C7.4 40.3 9.7 42.1 11.7 40.8C15.5 38.3 19.6 33.4 24 33.4C28.4 33.4 32.5 38.3 36.3 40.8C38.3 42.1 40.6 40.3 39.8 38.2L32.9 18.8C30.2 11.4 27.8 7.5 24 7.5Z';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0 transition-transform duration-300 ease-[var(--ease-out-expo)]"
    >
      <defs>
        <linearGradient id={fillId} x1="24" y1="6" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          {subtle ? (
            <>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.48" />
              <stop offset="55%" stopColor="currentColor" stopOpacity="0.24" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.12" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.98" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.58" />
            </>
          )}
        </linearGradient>
        <linearGradient id={rimId} x1="24" y1="7" x2="24" y2="41" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="currentColor" stopOpacity={subtle ? '0.32' : '0.45'} />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.04" />
        </linearGradient>
      </defs>
      <path d={d} fill={`url(#${fillId})`} stroke={`url(#${rimId})`} strokeWidth="0.85" />
    </svg>
  );
}
