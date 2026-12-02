import type { ProviderKind } from '../types';

/**
 * Bespoke geometric SVG brand emblems for all 5 NekoHub AI harnesses.
 * Designed on a crisp 24x24 optical grid so they stay razor-sharp from 12px to 24px
 * in both Obsidian Dark and Paper Light themes.
 */
export function HarnessIcon({
  provider,
  size = 15,
  className = '',
}: {
  provider: ProviderKind;
  size?: number;
  className?: string;
}) {
  const shared = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    'aria-hidden': true as const,
    className: `shrink-0 select-none ${className}`,
  };

  switch (provider) {
    case 'antigravity':
      // Levitating orbital delta / A-arc mark
      return (
        <svg {...shared}>
          <path
            d="M5.2 18.8C8.3 11.4 10.1 6.2 12 4.5c1.9 1.7 3.7 6.9 6.8 14.3"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M7.6 15.2c2.7-1.7 6.1-1.7 8.8 0"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="18.6" r="1.45" fill="currentColor" />
        </svg>
      );

    case 'claude_code':
      // 12-ray Anthropic starburst spark
      return (
        <svg {...shared}>
          <g stroke="currentColor" strokeWidth="2.05" strokeLinecap="round">
            <path d="M12 3.2v5.1" />
            <path d="M12 15.7v5.1" />
            <path d="M3.2 12h5.1" />
            <path d="M15.7 12h5.1" />
            <path d="M5.8 5.8l3.6 3.6" />
            <path d="M14.6 14.6l3.6 3.6" />
            <path d="M18.2 5.8l-3.6 3.6" />
            <path d="M9.4 14.6l-3.6 3.6" />
          </g>
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      );

    case 'codex':
      // Interwoven hexagonal blossom / Codex node mark
      return (
        <svg {...shared}>
          <path
            d="M12 3.4l6.9 4v9.2l-6.9 4-6.9-4V7.4l6.9-4Z"
            stroke="currentColor"
            strokeWidth="1.95"
            strokeLinejoin="round"
          />
          <path
            d="M12 3.4v5.1m6.9-1.1-4.4 2.55M18.9 16.6l-4.4-2.55M12 20.6v-5.1M5.1 16.6l4.4-2.55M5.1 7.4l4.4 2.55"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <polygon
            points="12,8.5 14.9,10.2 14.9,13.8 12,15.5 9.1,13.8 9.1,10.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'open_code':
      // Architectural nested terminal frame with prompt chevron
      return (
        <svg {...shared}>
          <rect
            x="3.2"
            y="4.2"
            width="17.6"
            height="15.6"
            rx="3.4"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M7.8 9.4 10.9 12l-3.1 2.6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M13 14.6h3.4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'neko_core':
    default:
      // Official Neko Peek monochrome silhouette (BRAND_SYSTEM.md §5)
      return (
        <svg {...shared} viewBox="0 0 256 256">
          <path
            fill="currentColor"
            d="M28 148C20 104 43 70 82 57c38-13 91-10 125 16 28 22 37 60 25 94-14 42-53 62-105 61-54-1-91-30-99-80Z"
          />
          <path
            d="M35 133c31 22 70 35 112 38 33 2 59-6 81-26"
            fill="none"
            stroke="var(--bg-elevated, #18181c)"
            strokeWidth="11"
            strokeLinecap="round"
          />
          <ellipse cx="111" cy="103" rx="11" ry="16" fill="var(--bg-elevated, #18181c)" />
          <ellipse cx="157" cy="100" rx="11" ry="16" fill="var(--bg-elevated, #18181c)" />
        </svg>
      );
  }
}

export const HARNESS_ACCENT_CLASS: Record<ProviderKind, string> = {
  antigravity: 'text-sky-400',
  claude_code: 'text-amber-400',
  codex: 'text-emerald-400',
  open_code: 'text-violet-400',
  neko_core: 'text-[var(--ink-primary)]',
};
