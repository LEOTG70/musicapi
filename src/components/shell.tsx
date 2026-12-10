"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { PlayerBar, MiniPlayer } from "@/components/player-bar";
import { NowPlayingOverlay } from "@/components/now-playing";
import { QueueDrawer } from "@/components/queue-drawer";
import { AddToPlaylistDialog } from "@/components/add-to-playlist";
import { usePlayer } from "@/components/player";
import { cn } from "@/lib/client";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/search", label: "Search", icon: "search" },
  { href: "/library", label: "Library", icon: "library" },
];

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-lime text-black shadow-[0_12px_30px_-12px_rgba(208,247,95,0.8)]">
        <Icon name="disc" size={22} />
        <span className="absolute h-1.5 w-1.5 rounded-full bg-black" />
      </span>
      {!compact ? (
        <span className="leading-none">
          <span className="block text-[15px] font-extrabold tracking-tight text-white">MusicAPI</span>
          <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.22em] text-white/35">Reimagined</span>
        </span>
      ) : null}
    </Link>
  );
}

function SideRail() {
  const pathname = usePathname();
  const { isPlaying, current, openNowPlaying, queue } = usePlayer();

  return (
    <aside className="rail fixed bottom-4 left-4 top-4 z-40 hidden w-[76px] flex-col items-center rounded-[28px] py-5 md:flex">
      <BrandMark compact />
      <nav className="mt-8 flex w-full flex-col items-center gap-2">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group flex w-[58px] flex-col items-center gap-1.5 rounded-2xl py-2.5 transition",
                active ? "bg-lime/12 text-lime" : "text-white/45 hover:bg-white/[0.06] hover:text-white",
              )}
            >
              <Icon name={item.icon} size={20} />
              <span className="text-[10px] font-semibold tracking-wide">{item.label}</span>
            </Link>
          );
        })}
        <Link
          href="/library?tab=liked"
          className="group flex w-[58px] flex-col items-center gap-1.5 rounded-2xl py-2.5 text-white/45 transition hover:bg-white/[0.06] hover:text-white"
        >
          <Icon name="heart" size={20} />
          <span className="text-[10px] font-semibold tracking-wide">Liked</span>
        </Link>
        <Link
          href="/library?tab=history"
          className="group flex w-[58px] flex-col items-center gap-1.5 rounded-2xl py-2.5 text-white/45 transition hover:bg-white/[0.06] hover:text-white"
        >
          <Icon name="clock" size={20} />
          <span className="text-[10px] font-semibold tracking-wide">Recent</span>
        </Link>
      </nav>

      <div className="mt-auto flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={openNowPlaying}
          className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white/70 transition hover:border-lime/40 hover:text-lime"
          aria-label="Open Now Playing"
        >
          {current && isPlaying ? (
            <span className="equalize">
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Icon name="headphones" size={19} />
          )}
          {queue.length > 0 ? (
            <span className="absolute -right-1 -top-1 rounded-full bg-lime px-1.5 text-[9px] font-bold text-black">
              {queue.length}
            </span>
          ) : null}
        </button>
        <span className="text-[9px] uppercase tracking-[0.14em] text-white/25">v3.6</span>
      </div>
    </aside>
  );
}

function MobileHeader() {
  const { openNowPlaying, current, isPlaying } = usePlayer();
  return (
    <header className="fixed inset-x-3 top-3 z-40 flex items-center justify-between rounded-2xl px-3 py-2.5 glass md:hidden">
      <BrandMark />
      <div className="flex items-center gap-1">
        <Link href="/search" className="icon-btn" aria-label="Search">
          <Icon name="search" size={19} />
        </Link>
        <button type="button" onClick={openNowPlaying} className="icon-btn" data-active={Boolean(current) && isPlaying} aria-label="Now playing">
          <Icon name="headphones" size={19} />
        </button>
        <Link href="/library" className="icon-btn" aria-label="Library">
          <Icon name="library" size={19} />
        </Link>
      </div>
    </header>
  );
}

function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-3 bottom-3 z-50 flex items-center justify-around rounded-full px-2 py-2 glass md:hidden">
      {NAV.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "relative flex min-w-[76px] flex-col items-center gap-1 rounded-full py-1.5 text-[10px] font-semibold transition",
              active ? "text-black" : "text-white/55",
            )}
          >
            {active ? <span className="absolute inset-0 -z-10 rounded-full bg-lime" /> : null}
            <Icon name={item.icon} size={19} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { nowPlayingOpen, queueOpen, addToPlaylistTrack } = usePlayer();
  return (
    <div className="min-h-dvh">
      <SideRail />
      <MobileHeader />
      <main className="mx-auto w-full max-w-[1560px] px-4 pb-[188px] pt-[86px] sm:px-6 md:pb-[130px] md:pl-[104px] md:pt-8 lg:px-8 lg:pl-[112px]">
        {children}
      </main>
      <PlayerBar />
      <MiniPlayer />
      <MobileNav />
      {nowPlayingOpen ? <NowPlayingOverlay /> : null}
      {queueOpen ? <QueueDrawer /> : null}
      {addToPlaylistTrack ? <AddToPlaylistDialog /> : null}
    </div>
  );
}
