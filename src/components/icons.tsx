"use client";

import type { ReactNode } from "react";

export type IconName =
  | "home"
  | "search"
  | "library"
  | "play"
  | "pause"
  | "next"
  | "prev"
  | "shuffle"
  | "repeat"
  | "repeatOne"
  | "heart"
  | "plus"
  | "close"
  | "volume"
  | "mute"
  | "queue"
  | "mic"
  | "chevronLeft"
  | "chevronRight"
  | "more"
  | "download"
  | "sparkle"
  | "check"
  | "trash"
  | "clock"
  | "disc"
  | "user"
  | "globe"
  | "expand"
  | "radio"
  | "pencil"
  | "trending"
  | "headphones"
  | "comment";

const stroke: Record<string, ReactNode> = {
  home: <path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19Z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  library: (
    <>
      <path d="M4 5v14" />
      <path d="M9 5v14" />
      <path d="m14.5 5.7 4.7 12.6" />
    </>
  ),
  next: (
    <>
      <path d="M18 5v14" />
      <path d="M15 12 5 5.8v12.4Z" />
    </>
  ),
  prev: (
    <>
      <path d="M6 5v14" />
      <path d="m9 12 10-6.2v12.4Z" />
    </>
  ),
  shuffle: (
    <>
      <path d="M16 4h4v4" />
      <path d="M4 20 20 4" />
      <path d="M16 20h4v-4" />
      <path d="M4 4l5 5" />
      <path d="m15 15 5 5" />
    </>
  ),
  repeat: (
    <>
      <path d="m17 3 3 3-3 3" />
      <path d="M20 6H8a4 4 0 0 0-4 4v1" />
      <path d="m7 21-3-3 3-3" />
      <path d="M4 18h12a4 4 0 0 0 4-4v-1" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  volume: (
    <>
      <path d="M4 9.5h3.5L12 6v12L7.5 14.5H4Z" />
      <path d="M16 9a4.5 4.5 0 0 1 0 6" />
      <path d="M18.5 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5h3.5L12 6v12L7.5 14.5H4Z" />
      <path d="m16.5 9.5 4 5" />
      <path d="m20.5 9.5-4 5" />
    </>
  ),
  queue: (
    <>
      <path d="M4 6h11" />
      <path d="M4 12h11" />
      <path d="M4 18h7" />
      <path d="M18 10v9" />
      <circle cx="16" cy="19" r="2" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 12a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18.5V21" />
    </>
  ),
  chevronLeft: <path d="m15 5-7 7 7 7" />,
  chevronRight: <path d="m9 5 7 7-7 7" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="19" cy="12" r="1.4" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10" />
      <path d="m8 11 4 4 4-4" />
      <path d="M5 19h14" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3.5 13.7 9l5.3 1.8-5.3 1.7L12 18l-1.7-5.5L5 10.8 10.3 9Z" />
      <path d="M18.5 16.5 19.3 19l2.2.8-2.2.7-.8 2.5" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="m6 7 1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.5l3 1.8" />
    </>
  ),
  disc: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2.4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20c1.4-3.6 4.1-5.4 7.5-5.4s6.1 1.8 7.5 5.4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17" />
      <path d="M12 3.5c2.5 2.4 3.8 5.3 3.8 8.5S14.5 18.1 12 20.5c-2.5-2.4-3.8-5.3-3.8-8.5S9.5 5.9 12 3.5Z" />
    </>
  ),
  expand: (
    <>
      <path d="M9 4H4v5" />
      <path d="M15 20h5v-5" />
      <path d="m4 4 6 6" />
      <path d="m20 20-6-6" />
    </>
  ),
  radio: (
    <>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9" />
      <path d="M16.5 16.5a6.4 6.4 0 0 0 0-9" />
      <path d="M4.8 4.8a10.2 10.2 0 0 0 0 14.4" />
      <path d="M19.2 19.2a10.2 10.2 0 0 0 0-14.4" />
    </>
  ),
  pencil: (
    <>
      <path d="m4 20 1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5Z" />
      <path d="m14.5 6 3.5 3.5" />
    </>
  ),
  trending: (
    <>
      <path d="m4 16 5-5 3.5 3.5L20 7" />
      <path d="M20 12V7h-5" />
    </>
  ),
  headphones: (
    <>
      <path d="M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15" />
      <rect x="3" y="14" width="4" height="6" rx="2" />
      <rect x="17" y="14" width="4" height="6" rx="2" />
    </>
  ),
  comment: (
    <>
      <path d="M4.5 5.5h15v10.5h-8L6 20v-4H4.5Z" />
    </>
  ),
};

export function Icon({
  name,
  size = 20,
  className = "",
  filled = false,
}: {
  name: IconName;
  size?: number;
  className?: string;
  filled?: boolean;
}) {
  if (name === "play") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <path d="M7 4.6c0-.9 1-1.5 1.8-1L20 11c.8.5.8 1.6 0 2l-11.2 7.4c-.8.5-1.8-.1-1.8-1Z" />
      </svg>
    );
  }
  if (name === "pause") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
        <rect x="6" y="4" width="4.4" height="16" rx="1.6" />
        <rect x="13.6" y="4" width="4.4" height="16" rx="1.6" />
      </svg>
    );
  }
  if (name === "heart") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={filled ? 0 : 1.7}
        className={className}
        aria-hidden
      >
        <path d="M12 20.3 4.7 13a4.8 4.8 0 0 1 0-6.8 4.7 4.7 0 0 1 6.7 0L12 6.8l.6-.6a4.7 4.7 0 0 1 6.7 0 4.8 4.8 0 0 1 0 6.8Z" />
      </svg>
    );
  }
  if (name === "repeatOne") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden
      >
        <path d="m17 3 3 3-3 3" />
        <path d="M20 6H8a4 4 0 0 0-4 4v1" />
        <path d="m7 21-3-3 3-3" />
        <path d="M4 18h12a4 4 0 0 0 4-4v-1" />
        <path d="M11.6 10.4 12.8 9.6v4.8" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {stroke[name] ?? null}
    </svg>
  );
}
