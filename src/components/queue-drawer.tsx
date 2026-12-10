"use client";

import { useEffect } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { Cover } from "@/components/ui";
import { formatDuration } from "@/lib/client";

export function QueueDrawer() {
  const { queue, index, current, updateQueueOpen, play, removeFromQueue, clearQueue, isPlaying, toggle } = usePlayer();

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[75] flex justify-end">
      <button type="button" aria-label="Close queue" className="scrim absolute inset-0" onClick={() => updateQueueOpen(false)} />
      <aside className="fade-up relative flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0c0e12]/95 backdrop-blur-2xl">
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.16em] text-white/50">Up next</p>
            <p className="mt-1 text-lg font-semibold text-white">
              {queue.length} {queue.length === 1 ? "track" : "tracks"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={clearQueue} className="icon-btn" aria-label="Clear queue">
              <Icon name="trash" size={17} />
            </button>
            <button type="button" onClick={() => updateQueueOpen(false)} className="icon-btn" aria-label="Close queue">
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>

        {current ? (
          <div className="border-b border-white/8 px-5 py-4">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-lime">Now playing</p>
            <div className="flex items-center gap-3">
              <Cover src={current.cover} alt={current.title} id={current.id} className="h-14 w-14" rounded="rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{current.title}</p>
                <p className="truncate text-xs text-white/45">{current.artist}</p>
              </div>
              <button type="button" onClick={toggle} className="icon-btn" aria-label={isPlaying ? "Pause" : "Play"}>
                <Icon name={isPlaying ? "pause" : "play"} size={16} />
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto px-3 py-3">
          {queue.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-white/40">The queue is empty. Play something to start.</p>
          ) : (
            queue.map((track, position) => {
              const active = current?.id === track.id;
              return (
                <div
                  key={`${track.id}-${position}`}
                  className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/[0.05]"
                  data-active={active}
                >
                  <button
                    type="button"
                    onClick={() => play(track, queue)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="w-4 text-center text-[11px] tabular-nums text-white/35">
                      {active && isPlaying ? "▶" : position + 1}
                    </span>
                    <Cover src={track.cover} alt={track.title} id={track.id} className="h-10 w-10" rounded="rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-medium ${active ? "text-lime" : "text-white"}`}>
                        {track.title}
                      </span>
                      <span className="block truncate text-[11px] text-white/40">{track.artist}</span>
                    </span>
                  </button>
                  <span className="text-[11px] tabular-nums text-white/30">{formatDuration(track.duration)}</span>
                  <button
                    type="button"
                    onClick={() => removeFromQueue(position)}
                    aria-label="Remove from queue"
                    className="icon-btn h-8 w-8 opacity-0 transition group-hover:opacity-100"
                  >
                    <Icon name="close" size={15} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-white/8 px-5 py-4">
          <p className="text-[11px] leading-relaxed text-white/35">
            When the queue ends, Infinite Radio queues similar tracks automatically. Position {Math.min(index + 1, queue.length)} of{" "}
            {queue.length}.
          </p>
        </div>
      </aside>
    </div>
  );
}
