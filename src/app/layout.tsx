import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import Providers from "@/components/providers";

export const metadata: Metadata = {
  title: "MusicAPI — The music experience, reimagined",
  description:
    "A YesPlayMusic-style web player with a LastWave-style mobile shell. Search, stream, organize, and experience music from JioSaavn with synced lyrics, playlists, and listening stats.",
  applicationName: "MusicAPI",
  icons: {
    icon: [
      {
        url:
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0b0d10"/><circle cx="32" cy="32" r="17" fill="none" stroke="#d0f75f" stroke-width="3"/><circle cx="32" cy="32" r="5" fill="#d0f75f"/></svg>',
          ),
        type: "image/svg+xml",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#08090b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
