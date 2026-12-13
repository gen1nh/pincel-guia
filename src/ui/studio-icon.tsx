import type { ReactNode } from 'react';

export type StudioIconName = 'home' | 'book' | 'palette';

const shapes: Record<StudioIconName, ReactNode> = {
  home: (
    <path d="M10.6 3.5a2 2 0 0 1 2.8 0l7.1 6.4a1.5 1.5 0 0 1 .5 1.1v8a2 2 0 0 1-2 2h-4v-5.5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1V21H5a2 2 0 0 1-2-2v-8a1.5 1.5 0 0 1 .5-1.1l7.1-6.4Z" />
  ),
  book: (
    <path d="M2.5 5.8c3.3-1.5 6.2-1.1 8.5.5v14c-2.4-1.6-5.2-2-8.5-.5V5.8Zm10.5.5c2.3-1.6 5.2-2 8.5-.5v14c-3.3-1.5-6.1-1.1-8.5.5v-14Z" />
  ),
  palette: (
    <path d="M12 2.5a9.5 9.5 0 0 0 0 19h1.5a2.5 2.5 0 0 0 1.9-4.1 1.1 1.1 0 0 1 .8-1.8H18a3.5 3.5 0 0 0 3.5-3.5A9.5 9.5 0 0 0 12 2.5ZM7 12a1.3 1.3 0 1 1 0-2.6A1.3 1.3 0 0 1 7 12Zm3-3.6a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Zm4 0a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Zm3 3.6a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Z" />
  ),
};

export function StudioIcon({
  name,
  size = 24,
}: {
  name: StudioIconName;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      fillRule="evenodd"
      aria-hidden="true"
    >
      {shapes[name]}
    </svg>
  );
}
