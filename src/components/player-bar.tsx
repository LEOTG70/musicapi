"use client";

import type { CSSProperties } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { Cover } from "@/components/ui";
import { cn, formatDuration } from "@/lib/client";

function progressStyle(percent: number): CSSProperties {
  return { "--progress": `${Math.max(0, Math.min(100, percent))}%` } as CSSProperties;
}

export function PlayerBar() {
  const player = usePlayer();
  const {
    current,
    isPlaying,
    progress,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    toggle,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    isFavorite,
    toggleFavorite,
    openNowPlaying,
    updateQueueOpen,
    queue,
    sleepMinutes,
  } = player;

  const total = duration || current?.duration || 0;
  const percent = total ? (progress / total) * 100 : 0;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 hidden px-4 pb-4 md:block md:pl-[100px]">
      <div className="pointer-events-auto glass mx-auto flex w-full max-w-[1560px] items-center gap-4 rounded-[26px] px-4 py-3 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.95)]">
        <div className="flex min-w-0 flex-[1.1] items-center gap-3">
          {current ? (
            <>
              <button type="button" onClick={openNowPlaying} className="shrink-0" aria-label="Open Now Playing">
                <Cover src={current.cover} alt={current.title} id={current.id} className="h-14 w-14" rounded="rounded-xl" />
              </button>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={openNowPlaying}
                  className="block max-w-full truncate text-left text-sm font-semibold text-white hover:underline"
                >
                  {current.title}
                </button>
                <p className="mt-0.5 truncate text-xs text-white/45">{current.artist}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleFavorite(current)}
                aria-label="Toggle like"
                className="icon-btn ml-1 h-9 w-9 shrink-0"
                data-active={isFavorite(current.id)}
              >
                <Icon name="heart" size={17} filled={isFavorite(current.id)} />
              </button>
            </>
          ) : (
            <>
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/30">
                <Icon name="disc" size={22} />
              </div>
              <div>
                <p className="text-sm font-semibold text-white/70">Nothing playing</p>
                <p className="mt-0.5 text-xs text-white/35">Pick a track to start the room.</p>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-[1.5] flex-col items-center gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleShuffle}
              className="icon-btn h-9 w-9"
              data-active={shuffle}
              aria-label="Toggle shuffle"
            >
              <Icon name="shuffle" size={16} />
            </button>
            <button type="button" onClick={prev} className="icon-btn h-9 w-9" aria-label="Previous track" disabled={!current}>
              <Icon name="prev" size={18} />
            </button>
            <button
              type="button"
              onClick={toggle}
              disabled={!current}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-lime text-black transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon name={isPlaying ? "pause" : "play"} size={19} className={isPlaying ? "" : "translate-x-[1px]"} />
            </button>
            <button type="button" onClick={next} className="icon-btn h-9 w-9" aria-label="Next track" disabled={!current}>
              <Icon name="next" size={18} />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              className="icon-btn h-9 w-9"
              data-active={repeat !== "off"}
              aria-label={`Repeat ${repeat}`}
            >
              <Icon name={repeat === "one" ? "repeatOne" : "repeat"} size={16} />
            </button>
          </div>
          <div className="flex w-full items-center gap-2.5">
            <span className="w-9 text-right text-[10px] tabular-nums text-white/40">{formatDuration(progress)}</span>
            <input
              type="range"
              className="seek flex-1"
              min={0}
              max={total || 0}
              step={1}
              value={Math.min(progress, total || 0)}
              onChange={(event) => seek(Number(event.target.value))}
              style={progressStyle(percent)}
              aria-label="Seek"
              disabled={!current}
            />
            <span className="w-9 text-[10px] tabular-nums text-white/40">{formatDuration(total)}</span>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-end gap-1">
          {sleepMinutes ? (
            <span className="mr-1 rounded-full border border-lime/30 bg-lime/10 px-2 py-1 text-[10px] font-semibold text-lime">
              {sleepMinutes}m
            </span>
          ) : null}
          <button
            type="button"
            onClick={openNowPlaying}
            className="icon-btn h-9 w-9"
            aria-label="Lyrics and Now Playing"
            data-active={player.nowPlayingOpen}
          >
            <Icon name="mic" size={17} />
          </button>
          <button
            type="button"
            onClick={() => updateQueueOpen(true)}
            className="icon-btn relative h-9 w-9"
            aria-label="Open queue"
          >
            <Icon name="queue" size={17} />
            {queue.length > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 rounded-full bg-lime px-1 text-[9px] font-bold text-black">
                {queue.length}
              </span>
            ) : null}
          </button>
          <div className="hidden items-center gap-1 xl:flex">
            <button type="button" onClick={toggleMute} className="icon-btn h-9 w-9" aria-label="Mute">
              <Icon name={muted || volume === 0 ? "mute" : "volume"} size={17} />
            </button>
            <input
              type="range"
              className="seek w-20"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              style={progressStyle((muted ? 0 : volume) * 100)}
              aria-label="Volume"
            />
          </div>
          <button type="button" onClick={openNowPlaying} className="icon-btn h-9 w-9" aria-label="Expand player">
            <Icon name="expand" size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function MiniPlayer() {
  const { current, isPlaying, toggle, next, openNowPlaying, progress, duration, queue } = usePlayer();
  if (!current) return null;
  const total = duration || current.duration || 0;
  const percent = total ? (progress / total) * 100 : 0;

  return (
    <div className="fixed inset-x-3 bottom-[86px] z-50 md:hidden">
      <div className="glass relative overflow-hidden rounded-2xl">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-white/10">
          <div className="h-full bg-lime transition-[width] duration-500" style={{ width: `${percent}%` }} />
        </div>
        <div className="flex items-center gap-3 p-2.5">
          <button type="button" onClick={openNowPlaying} aria-label="Open Now Playing">
            <Cover src={current.cover} alt={current.title} id={current.id} className="h-11 w-11" rounded="rounded-lg" />
          </button>
          <button type="button" onClick={openNowPlaying} className="min-w-0 flex-1 text-left">
            <p className="truncate text-sm font-semibold text-white">{current.title}</p>
            <p className="truncate text-[11px] text-white/45">
              {current.artist}
              {queue.length > 1 ? ` · ${queue.length} in queue` : ""}
            </p>
          </button>
          <button
            type="button"
            onClick={toggle}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-lime text-black"
          >
            <Icon name={isPlaying ? "pause" : "play"} size={17} className={isPlaying ? "" : "translate-x-[1px]"} />
          </button>
          <button type="button" onClick={next} aria-label="Next" className={cn("icon-btn h-9 w-9 text-white/70")}>
            <Icon name="next" size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
