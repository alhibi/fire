import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  bookmark: <path d="M6.5 4h11v17l-5.5-4.1L6.5 21z" />,
  check: <path d="m5 13 4.2 4L19 7" />,
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="15" cy="17" r="2" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  back: <path d="m9 5 7 7-7 7" />,
  forward: <path d="M19 12H5m6-6-6 6 6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.8V12l3 1.8" />
    </>
  ),
  trash: <path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.9 13h9.2l.9-13" />,
  refresh: (
    <>
      <path d="M20 11.5A8 8 0 1 0 18 17" />
      <path d="M20 4.5v6h-6" />
    </>
  ),
  external: (
    <>
      <path d="M13.5 4H20v6.5" />
      <path d="M20 4 10.5 13.5" />
      <path d="M18 14.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  list: <path d="M8 6.5h11M8 12h11M8 17.5h11M4.2 6.5h.01M4.2 12h.01M4.2 17.5h.01" />,
  book: (
    <>
      <path d="M4 5.6A2.6 2.6 0 0 1 6.6 3H20v15.2H6.6A2.6 2.6 0 0 0 4 20.8z" />
      <path d="M4 20.8V5.6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.35,
  className,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}
