import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  open: <path d="M3 6.5V17a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5a1 1 0 0 0-1-1h-6L8.5 5H4a1 1 0 0 0-1 1.5z" />,
  select: <path d="M5 3l11 6.5-5 1.2L8.8 16z" />,
  crop: <path d="M6 2.5V14h11.5M2.5 6H14v11.5" />,
  rect: <rect x="3.5" y="5" width="13" height="10" />,
  ellipse: <ellipse cx="10" cy="10" rx="7" ry="5.5" />,
  arrow: <path d="M4 16L15 5M8.5 5H15v6.5" />,
  line: <path d="M4 16L16 4" />,
  pen: <path d="M3.5 15.5c3-1 3.5-6 6.5-7s3 3.5 6.5 2.5" />,
  text: <path d="M4.5 5h11M10 5v11M7.5 16h5" />,
  highlight: <path d="M3 16h14M6 13l7-8 3 2.5-7 8H6z" />,
  redact: (
    <>
      <rect x="3" y="6" width="14" height="8" fill="currentColor" />
    </>
  ),
  mosaic: <path d="M3.5 3.5h4v4h-4zM12.5 3.5h4v4h-4zM8 8h4v4H8zM3.5 12.5h4v4h-4zM12.5 12.5h4v4h-4z" />,
  blur: (
    <>
      <circle cx="10" cy="10" r="2" />
      <circle cx="10" cy="10" r="5" strokeDasharray="2 2" />
      <circle cx="10" cy="10" r="7.5" strokeDasharray="1 3" />
    </>
  ),
  measure: <path d="M3 13.5L13.5 3 17 6.5 6.5 17zM6 10.5l1.5 1.5M8.5 8l2 2M11 5.5l1.5 1.5" />,
  eyedropper: <path d="M12.5 4.5l3 3M14 3l3 3-2 2-3-3zM12 7l-7.5 7.5L4 17l2.5-.5L14 9" />,
  undo: <path d="M7 6L3.5 9.5 7 13M4 9.5h8a4.5 4.5 0 0 1 0 9H9" />,
  redo: <path d="M13 6l3.5 3.5L13 13M16 9.5H8a4.5 4.5 0 0 0 0 9h3" />,
  numbered: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M8.5 7.5L10.3 6.5V13.5" />
    </>
  ),
  trash: <path d="M4 6h12M8 6V4h4v2M5.5 6l1 11h7l1-11" />,
  copy: <path d="M7 7h9v10H7zM4 13V3h9" />,
  image: (
    <>
      <rect x="3" y="4" width="14" height="12" />
      <path d="M3 13l4-4 3 3 2-2 5 5" />
    </>
  ),
  textOnly: <path d="M4 5h12M4 9h12M4 13h8" />,
  download: <path d="M10 3v10M6 9l4 4 4-4M4 17h12" />,
  file: <path d="M5 2h7l4 4v12H5zM12 2v4h4M8 11h5M8 14h5" />,
  more: <path d="M5 10h.01M10 10h.01M15 10h.01" strokeWidth="3" strokeLinecap="round" />,
  plus: <path d="M10 4v12M4 10h12" />,
  minus: <path d="M4 10h12" />,
  fit: <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />,
  dup: <path d="M7 7h9v9H7zM4 13V4h9" />,
  group: <path d="M3 3h5v5H3zM12 12h5v5h-5zM3 12h5M12 3h5v5" />,
  ungroup: <path d="M3 3h6v6H3zM11 11h6v6h-6z" />,
  up: <path d="M10 16V4M5 9l5-5 5 5" />,
  down: <path d="M10 4v12M5 11l5 5 5-5" />,
  panel: <path d="M3 4h14v12H3zM12 4v12" />,
  drag: <path d="M7 5h.01M13 5h.01M7 10h.01M13 10h.01M7 15h.01M13 15h.01" strokeWidth="2.5" strokeLinecap="round" />,
  close: <path d="M5 5l10 10M15 5L5 15" />,
  check: <path d="M4 10.5l4 4 8-9" />,
  capture: <path d="M3 7V4h3M14 4h3v3M17 13v3h-3M6 16H3v-3M7 8h6v4H7z" />,
};

export function Icon({ name, size = 18 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}
