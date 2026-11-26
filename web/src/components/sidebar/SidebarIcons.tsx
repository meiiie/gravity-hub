/**
 * Antigravity-style sidebar panel toggle icon: rounded frame with a filled left pane
 * when the sidebar is expanded and a clean outline divider when collapsed.
 */
export function SidebarToggleIcon({
  open = true,
  className = 'h-4 w-4',
}: {
  open?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0`}
    >
      <rect
        x="1.75"
        y="2.25"
        width="12.5"
        height="11.5"
        rx="2.2"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <path
        d="M6 2.5V13.5"
        stroke="currentColor"
        strokeWidth="1.35"
        className="transition-opacity duration-150"
      />
      <rect
        x="2.4"
        y="2.9"
        width="3.4"
        height="10.2"
        rx="1.2"
        fill="currentColor"
        className={`transition-opacity duration-150 ${open ? 'opacity-90' : 'opacity-0'}`}
      />
    </svg>
  );
}

/** Antigravity-style horizontal briefcase / toolkit glyph for Customizations. */
export function CustomizationsIcon({ className = 'h-[15px] w-[15px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={`${className} shrink-0`}
    >
      <path
        d="M5.75 4.25V3.4C5.75 2.76 6.26 2.25 6.9 2.25H9.1C9.74 2.25 10.25 2.76 10.25 3.4V4.25"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <rect
        x="1.75"
        y="4.25"
        width="12.5"
        height="9"
        rx="1.8"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <path d="M1.9 8.25H14.1" stroke="currentColor" strokeWidth="1.2" />
      <path d="M7.1 8.25H8.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
