import { useId } from 'react';

/**
 * Minimal geometric Antigravity-inspired emblem used in the Sidebar header (18px)
 * and centered above the New Conversation welcome greeting (52px).
 * Uses React `useId()` so duplicate responsive mounts never share hidden `<linearGradient>` IDs.
 */
export function BrandMark({ size = 20, subtle = false }: { size?: number; subtle?: boolean }) {
  const uid = useId();
  const gradId = `gh-brand-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={gradId} x1="24" y1="6" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          {subtle ? (
            <>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.42" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.14" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.96" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.58" />
            </>
          )}
        </linearGradient>
      </defs>
      <path
        d="M24 7.5C20.2 7.5 17.8 11.4 15.1 18.8L8.2 38.2C7.4 40.3 9.7 42.1 11.7 40.8C15.5 38.3 19.6 33.4 24 33.4C28.4 33.4 32.5 38.3 36.3 40.8C38.3 42.1 40.6 40.3 39.8 38.2L32.9 18.8C30.2 11.4 27.8 7.5 24 7.5Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
}
