"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons";
import { usePlayer } from "@/components/player";
import { useToast } from "@/components/toast";
import { Cover } from "@/components/ui";
import { accentFromId, cn, formatDate, formatDuration } from "@/lib/client";
import { useApi } from "@/lib/use-api";
import { apiSend } from "@/lib/client";
import type { LyricsPayload, Track } from "@/lib/types";

type Tab = "lyrics" | "queue" | "similar" | "comments";

type CommentRow = { id: number; author: string; body: string; likes: number; createdAt: string };

export function NowPlayingOverlay() {
  const player = usePlayer();
  const { toast } = useToast();
  const {
    current,
    closeNowPlaying,
    isPlaying,
    toggle,
    next,
    prev,
    seek,
    progress,
    duration,
    volume,
    setVolume,
    muted,
    toggleMute,
    shuffle,
    toggleShuffle,
    repeat,
    cycleRepeat,
    queue,
    play,
    removeFromQueue,
    isFavorite,
    toggleFavorite,
    openAddToPlaylist,
    sleepMinutes,
    setSleepMinutes,
    updateQueueOpen,
  } = player;
  const [tab, setTab] = useState<Tab>("lyrics");
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [commentBody, setCommentBody] = useState("");
  const [author, setAuthor] = useState("Listener");
  const [localComments, setLocalComments] = useState<CommentRow[]>([]);
  const lyricsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem("musicapi.author");
    if (stored) setAuthor(stored);
  }, []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const lyricsUrl = current
    ? `/api/catalog/lyrics?artist=${encodeURIComponent(current.artist)}&title=${encodeURIComponent(
        current.title,
      )}&album=${encodeURIComponent(current.album)}&duration=${Math.round(current.duration)}`
    : null;
  const lyrics = useApi<LyricsPayload>(lyricsUrl);

  const similarUrl = current && tab === "similar" ? `/api/catalog/recommendations/${encodeURIComponent(current.id)}` : null;
  const similar = useApi<{ tracks: Track[] }>(similarUrl);

  const commentsUrl = current && tab === "comments" ? `/api/comments?trackId=${encodeURIComponent(current.id)}` : null;
  const comments = useApi<{ comments: CommentRow[] }>(commentsUrl);

  useEffect(() => {
    if (comments.data) setLocalComments(comments.data.comments);
  }, [comments.data]);

  const activeLine = useMemo(() => {
    const synced = lyrics.data?.synced ?? [];
    if (!synced.length) return -1;
    let index = -1;
    for (let position = 0; position < synced.length; position += 1) {
      if (synced[position].time <= progress + 0.25) index = position;
      else break;
    }
    return index;
  }, [lyrics.data, progress]);

  useEffect(() => {
    const container = lyricsRef.current;
    if (!container || activeLine < 0) return;
    const target = container.querySelector<HTMLElement>(`[data-line="${activeLine}"]`);
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeLine]);

  if (!current) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#08090b]">
        <button
          type="button"
          onClick={closeNowPlaying}
          className="icon-btn absolute left-4 top-4"
          aria-label="Close Now Playing"
        >
          <Icon name="close" size={20} />
        </button>
        <div className="text-center">
          <p className="text-lg font-semibold text-white">Nothing is playing</p>
          <p className="mt-1 text-sm text-white/45">Start a track and the listening room opens here.</p>
        </div>
      </div>
    );
  }

  const total = duration || current.duration || 0;
  const percent = total ? (progress / total) * 100 : 0;
  const { color, secondary } = accentFromId(current.id);

  async function postComment() {
    if (!current || !commentBody.trim()) return;
    try {
      window.localStorage.setItem("musicapi.author", author);
      const created = await apiSend<{ comment: CommentRow }>("/api/comments", "POST", {
        trackId: current.id,
        author,
        body: commentBody,
      });
      setLocalComments((rows) => [created.comment, ...rows]);
      setCommentBody("");
      toast("Comment posted", { tone: "success" });
    } catch (error) {
      toast("Could not post the comment", {
        description: error instanceof Error ? error.message : undefined,
        tone: "error",
      });
    }
  }

  async function like(id: number) {
    try {
      const updated = await apiSend<{ comment: CommentRow }>("/api/comments", "PATCH", { id });
      setLocalComments((rows) => rows.map((row) => (row.id === id ? { ...row, likes: updated.comment.likes } : row)));
    } catch {
      toast("Could not like the comment", { tone: "error" });
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-[#07080a]">
      <div
        className="absolute inset-0 -z-10"
        style={{
          background: `radial-gradient(120% 90% at 15% 0%, ${color}55, transparent 60%), radial-gradient(100% 80% at 90% 10%, ${secondary}44, transparent 55%), linear-gradient(180deg, #0b0d11 0%, #06070a 100%)`,
        }}
      />
      {current.cover ? (
        <div
          className="pointer-events-none absolute inset-0 -z-10 opacity-25 blur-3xl"
          style={{ backgroundImage: `url(${current.cover})`, backgroundSize: "cover", backgroundPosition: "center" }}
        />
      ) : null}

      <header className="flex items-center justify-between px-4 pt-4 sm:px-7">
        <button
          type="button"
          onClick={closeNowPlaying}
          className="icon-btn glass h-10 w-10"
          aria-label="Close Now Playing"
        >
          <Icon name="chevronLeft" size={19} />
        </button>
        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/40">Now playing</p>
          <p className="mt-0.5 max-w-[46vw] truncate text-xs font-medium text-white/70 sm:max-w-xs">
            {current.album || "Single"} · {current.artist}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => updateQueueOpen(true)}
            className="icon-btn glass h-10 w-10"
            aria-label="Open queue"
          >
            <Icon name="queue" size={18} />
          </button>
          <button
            type="button"
            onClick={() => openAddToPlaylist(current)}
            className="icon-btn glass h-10 w-10"
            aria-label="Add to playlist"
          >
            <Icon name="plus" size={18} />
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-center gap-1.5 px-4 pt-4">
        {(
          [
            ["lyrics", "Lyrics"],
            ["queue", `Up Next${queue.length ? ` · ${queue.length}` : ""}`],
            ["similar", "Similar"],
            ["comments", "Comments"],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <button key={value} type="button" className="pill-tab" data-active={tab === value} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-4 py-5 sm:px-7 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:overflow-hidden">
        <section className="flex flex-col items-center lg:justify-center">
          <div
            className="relative w-full max-w-[300px] sm:max-w-[330px]"
            onMouseMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setTilt({
                x: ((event.clientY - rect.top) / rect.height - 0.5) * -10,
                y: ((event.clientX - rect.left) / rect.width - 0.5) * 12,
              });
            }}
            onMouseLeave={() => setTilt({ x: 0, y: 0 })}
            style={{ perspective: "1000px" }}
          >
            <div
              className="relative transition-transform duration-200 ease-out"
              style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
            >
              <Cover
                src={current.cover}
                alt={current.title}
                id={current.id}
                rounded="rounded-[26px]"
                className="aspect-square w-full shadow-[0_40px_100px_-30px_rgba(0,0,0,0.95)]"
              />
              <div className="pointer-events-none absolute inset-0 rounded-[26px] bg-gradient-to-tr from-white/0 via-white/5 to-white/20 mix-blend-overlay" />
            </div>
          </div>

          <div className="mt-5 flex w-full max-w-[420px] items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold tracking-tight text-white sm:text-[28px]">{current.title}</h1>
              <p className="mt-1 truncate text-sm text-white/55">{current.artist}</p>
              <p className="mt-1 text-[11px] uppercase tracking-wider text-white/30">
                {current.album}
                {current.year ? ` · ${current.year}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleFavorite(current)}
              className="icon-btn h-10 w-10 shrink-0"
              data-active={isFavorite(current.id)}
              aria-label="Like track"
            >
              <Icon name="heart" size={21} filled={isFavorite(current.id)} />
            </button>
          </div>

          <div className="mt-4 w-full max-w-[420px]">
            <input
              type="range"
              className="seek w-full"
              min={0}
              max={total || 0}
              value={Math.min(progress, total || 0)}
              step={1}
              onChange={(event) => seek(Number(event.target.value))}
              style={{ "--progress": `${percent}%` } as CSSProperties}
              aria-label="Seek"
            />
            <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/45">
              <span>{formatDuration(progress)}</span>
              <span>-{formatDuration(Math.max(total - progress, 0))}</span>
            </div>

            <div className="mt-3 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={toggleShuffle}
                className="icon-btn h-10 w-10"
                data-active={shuffle}
                aria-label="Shuffle"
              >
                <Icon name="shuffle" size={18} />
              </button>
              <button type="button" onClick={prev} className="icon-btn h-11 w-11 text-white" aria-label="Previous">
                <Icon name="prev" size={22} />
              </button>
              <button
                type="button"
                onClick={toggle}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-lime text-black shadow-[0_20px_50px_-18px_rgba(208,247,95,0.8)] transition hover:scale-105 active:scale-95"
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                <Icon name={isPlaying ? "pause" : "play"} size={26} className={isPlaying ? "" : "translate-x-[2px]"} />
              </button>
              <button type="button" onClick={next} className="icon-btn h-11 w-11 text-white" aria-label="Next">
                <Icon name="next" size={22} />
              </button>
              <button
                type="button"
                onClick={cycleRepeat}
                className="icon-btn h-10 w-10"
                data-active={repeat !== "off"}
                aria-label={`Repeat ${repeat}`}
              >
                <Icon name={repeat === "one" ? "repeatOne" : "repeat"} size={18} />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4">
              <div className="flex flex-1 items-center gap-2">
                <button type="button" onClick={toggleMute} className="icon-btn h-8 w-8" aria-label="Mute">
                  <Icon name={muted || volume === 0 ? "mute" : "volume"} size={17} />
                </button>
                <input
                  type="range"
                  className="seek flex-1"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  style={{ "--progress": `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
                  aria-label="Volume"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-white/30">Sleep</span>
                {[15, 30, 60].map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => setSleepMinutes(sleepMinutes === minutes ? null : minutes)}
                    className="rounded-full border border-white/10 px-2 py-1 text-[10px] font-semibold text-white/50 transition hover:border-lime/40 hover:text-lime"
                    data-active={sleepMinutes === minutes}
                  >
                    {minutes}m
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="min-h-[320px] rounded-3xl border border-white/8 bg-black/25 p-4 backdrop-blur-xl sm:p-6 lg:min-h-0 lg:overflow-hidden">
          {tab === "lyrics" ? (
            <div ref={lyricsRef} className="h-full max-h-[52vh] overflow-y-auto pr-2 lg:max-h-full">
              {lyrics.loading ? (
                <div className="space-y-3 py-6">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className="shimmer h-5 rounded-full" style={{ width: `${60 + (index % 4) * 9}%` }} />
                  ))}
                </div>
              ) : lyrics.data?.found ? (
                <div className="space-y-1 py-2">
                  {lyrics.data.synced.length ? (
                    lyrics.data.synced.map((line, index) => (
                      <button
                        key={`${line.time}-${index}`}
                        type="button"
                        data-line={index}
                        data-active={index === activeLine}
                        onClick={() => seek(line.time)}
                        className="lyrics-line block w-full rounded-lg px-3 py-2 text-left text-lg font-medium leading-snug text-white/80 hover:bg-white/[0.04] sm:text-xl"
                      >
                        {line.text}
                      </button>
                    ))
                  ) : (
                    <div className="space-y-2.5 px-3 py-2">
                      {lyrics.data.plain.split("\n").map((line, index) =>
                        line.trim() ? (
                          <p key={index} className="text-lg leading-relaxed text-white/75 sm:text-xl">
                            {line}
                          </p>
                        ) : (
                          <span key={index} className="block h-2" />
                        ),
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between px-3 pt-6 text-[10px] uppercase tracking-wider text-white/30">
                    <span>{lyrics.data.source}</span>
                    <span>{lyrics.data.synced.length ? "Synced · tap a line to seek" : "Unsynced lyrics"}</span>
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.05] text-white/40">
                    <Icon name="mic" size={22} />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-white/80">No lyrics found for this track</p>
                  <p className="mt-1 max-w-xs text-xs text-white/40">
                    Lyrics come from LRCLib. Not every song in the catalog has a match — nothing is invented here.
                  </p>
                </div>
              )}
            </div>
          ) : null}

          {tab === "queue" ? (
            <div className="h-full max-h-[52vh] space-y-1 overflow-y-auto lg:max-h-full">
              {queue.length === 0 ? (
                <p className="py-10 text-center text-sm text-white/40">Your queue is empty.</p>
              ) : (
                queue.map((track, position) => (
                  <div key={`${track.id}-${position}`} className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/[0.05]">
                    <button type="button" onClick={() => play(track, queue)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="w-4 text-center text-[11px] text-white/35">{position + 1}</span>
                      <Cover src={track.cover} alt={track.title} id={track.id} className="h-10 w-10" rounded="rounded-md" />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm font-medium", current.id === track.id ? "text-lime" : "text-white")}>
                          {track.title}
                        </span>
                        <span className="block truncate text-[11px] text-white/40">{track.artist}</span>
                      </span>
                    </button>
                    <span className="text-[11px] text-white/30">{formatDuration(track.duration)}</span>
                    <button
                      type="button"
                      onClick={() => removeFromQueue(position)}
                      className="icon-btn h-8 w-8 opacity-0 group-hover:opacity-100"
                      aria-label="Remove"
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {tab === "similar" ? (
            <div className="h-full max-h-[52vh] overflow-y-auto lg:max-h-full">
              {similar.loading ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <div key={index} className="shimmer h-12 rounded-xl" />
                  ))}
                </div>
              ) : similar.error ? (
                <p className="py-10 text-center text-sm text-white/45">{similar.error}</p>
              ) : (
                <div className="space-y-1">
                  {(similar.data?.tracks ?? []).map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => play(track, similar.data?.tracks ?? [])}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[0.05]"
                    >
                      <Cover src={track.cover} alt={track.title} id={track.id} className="h-11 w-11" rounded="rounded-md" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-white">{track.title}</span>
                        <span className="block truncate text-[11px] text-white/40">{track.artist}</span>
                      </span>
                      <Icon name="play" size={14} className="text-white/40" />
                    </button>
                  ))}
                  {similar.data && similar.data.tracks.length === 0 ? (
                    <p className="py-10 text-center text-sm text-white/40">No similar tracks were found.</p>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}

          {tab === "comments" ? (
            <div className="flex h-full max-h-[52vh] flex-col lg:max-h-full">
              <div className="flex gap-2">
                <input
                  value={author}
                  onChange={(event) => setAuthor(event.target.value)}
                  className="w-28 shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white outline-none focus:border-lime/50"
                  aria-label="Your name"
                />
                <input
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void postComment();
                  }}
                  placeholder="Share a thought about this track…"
                  className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-xs text-white outline-none placeholder:text-white/30 focus:border-lime/50"
                />
                <button
                  type="button"
                  onClick={postComment}
                  disabled={!commentBody.trim()}
                  className="btn-primary px-4 py-2 text-xs disabled:opacity-40"
                >
                  Post
                </button>
              </div>
              <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
                {comments.loading ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map((index) => (
                      <div key={index} className="shimmer h-16 rounded-xl" />
                    ))}
                  </div>
                ) : localComments.length ? (
                  localComments.map((comment) => (
                    <div key={comment.id} className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-white/80">{comment.author}</p>
                        <p className="text-[10px] text-white/30">{formatDate(comment.createdAt)}</p>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-white/75">{comment.body}</p>
                      <button
                        type="button"
                        onClick={() => like(comment.id)}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/50 transition hover:border-lime/40 hover:text-lime"
                      >
                        <Icon name="heart" size={11} /> {comment.likes}
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <Icon name="comment" size={22} className="text-white/30" />
                    <p className="mt-2 text-sm font-semibold text-white/70">No comments yet</p>
                    <p className="mt-1 max-w-xs text-xs text-white/35">
                      Comments are saved in the MusicAPI database and shared with everyone using this library.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
