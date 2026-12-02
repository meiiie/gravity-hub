/**
 * Official Neko Family v1 brand mark system (BRAND_SYSTEM.md).
 * One Neko, four behavioral poses:
 * - `peek`: Present, listening, ready (default mark, header, welcome)
 * - `tilt`: Curious 6.5deg tilt + Sky status dot (thinking, connecting, active Butler)
 * - `nap`: Resting curved eyes, zero perpetual loop (idle, paused, offline)
 * - `mochi`: Content soft-arch eyes (completed, paired)
 * Automatically switches to crisp monochrome below 18px per scale spec.
 */
export type NekoPose = 'peek' | 'tilt' | 'nap' | 'mochi';

export function BrandMark({
  size = 24,
  subtle = false,
  pose = 'peek',
  variant,
  className = '',
}: {
  size?: number;
  subtle?: boolean;
  pose?: NekoPose;
  variant?: 'color' | 'mono';
  className?: string;
}) {
  const effectiveVariant = variant ?? (size < 18 ? 'mono' : 'color');
  const headTransform = pose === 'tilt' ? 'rotate(-6.5 128 118)' : undefined;

  if (effectiveVariant === 'mono') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 256 256"
        fill="none"
        role="img"
        aria-label="NekoHub"
        className={`neko-mark shrink-0 select-none ${subtle ? 'opacity-90' : ''} ${className}`}
      >
        <path
          fill="currentColor"
          d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"
        />
        <path
          d="M35 133c31 22 70 35 112 38 33 2 59-6 81-26"
          fill="none"
          stroke="var(--bg-canvas, #111114)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <ellipse cx="111" cy="103" rx="10" ry="15" fill="var(--bg-canvas, #111114)" />
        <ellipse cx="157" cy="100" rx="10" ry="15" fill="var(--bg-canvas, #111114)" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      role="img"
      aria-label="NekoHub"
      className={`neko-mark shrink-0 select-none transition-transform duration-300 ease-[var(--ease-out-expo)] ${
        subtle ? 'opacity-95' : ''
      } ${className}`}
    >
      {/* Back curled tail silhouette */}
      <path
        fill="var(--neko-tail-back, #666363)"
        d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"
      />
      {/* Warm ivory Neko head & ears + pose-aware eyes */}
      <g transform={headTransform} className="transition-transform duration-300 ease-[var(--ease-out-expo)]">
        <path
          fill="var(--neko-head, #F5F0E6)"
          d="M61 133c-7-22-6-53 1-77 5-18 18-25 34-15 21-11 49-14 76-8 10-18 28-18 37 1 10 21 12 52 4 78-8 26-36 42-72 43-36 1-70-7-80-22Z"
        />
        {pose === 'nap' ? (
          <>
            <path
              d="M99 104c5 7 19 7 24 0"
              stroke="var(--neko-eye, #2A2928)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
            <path
              d="M145 101c5 7 19 7 24 0"
              stroke="var(--neko-eye, #2A2928)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
          </>
        ) : pose === 'mochi' ? (
          <>
            <path
              d="M99 107c5-8 19-8 24 0"
              stroke="var(--neko-eye, #2A2928)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
            <path
              d="M145 104c5-8 19-8 24 0"
              stroke="var(--neko-eye, #2A2928)"
              strokeWidth="7.5"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <ellipse
              className="neko-eye"
              cx={pose === 'tilt' ? '115' : '111'}
              cy="103"
              rx="10"
              ry="15"
              fill="var(--neko-eye, #2A2928)"
            />
            <ellipse
              className="neko-eye"
              cx={pose === 'tilt' ? '161' : '157'}
              cy="100"
              rx="10"
              ry="15"
              fill="var(--neko-eye, #2A2928)"
            />
          </>
        )}
      </g>
      {/* Front curled tail wrap (ownable brand signature) */}
      <path
        fill="var(--neko-tail-front, #858080)"
        d="M31 136c31 23 72 38 117 41 33 2 61-7 84-29 3 24-7 47-29 62-23 16-59 22-100 16-43-6-71-31-77-63-2-10 0-19 5-27Z"
      />
      {/* Optional Sky (#BBDDF2) status point on curious/thinking Tilt pose */}
      {pose === 'tilt' && (
        <circle cx="212" cy="54" r="11" fill="#BBDDF2" className="animate-pulse" />
      )}
    </svg>
  );
}
