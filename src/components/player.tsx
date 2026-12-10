"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Track } from "@/lib/types";
import { apiGet, apiSend } from "@/lib/client";
import { useToast } from "@/components/toast";

type RepeatMode = "off" | "all" | "one";

type PlayerContextValue = {
  current: Track | null;
  queue: Track[];
  index: number;
  isPlaying: boolean;
  progress: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  sleepMinutes: number | null;
  favoriteIds: Set<string>;
  favoritesVersion: number;
  nowPlayingOpen: boolean;
  queueOpen: boolean;
  addToPlaylistTrack: Track | null;
  play: (track: Track, context?: Track[]) => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (value: number) => void;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  removeFromQueue: (targetIndex: number) => void;
  clearQueue: () => void;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  updateQueueOpen: (open: boolean) => void;
  toggleFavorite: (track: Track) => void;
  isFavorite: (id: string) => boolean;
  refreshFavorites: () => void;
  openAddToPlaylist: (track: Track) => void;
  closeAddToPlaylist: () => void;
  setSleepMinutes: (minutes: number | null) => void;
};

const PlayerContext = createContext<PlayerContextValue | null>(null);

const VOLUME_KEY = "musicapi.volume";

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [sleepMinutes, setSleepMinutesState] = useState<number | null>(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [favoritesVersion, setFavoritesVersion] = useState(0);
  const [addToPlaylistTrack, setAddToPlaylistTrack] = useState<Track | null>(null);
  const [sleepDeadline, setSleepDeadline] = useState<number | null>(null);

  const recordedRef = useRef<Set<string>>(new Set());
  const current = queue[index] ?? null;

  const stateRef = useRef({ queue, index, shuffle, repeat, current });

  useEffect(() => {
    stateRef.current = { queue, index, shuffle, repeat, current };
  }, [queue, index, shuffle, repeat, current]);

  /* ------------------------------- audio setup ------------------------------ */
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "metadata";
    audioRef.current = audio;

    const stored = Number(window.localStorage.getItem(VOLUME_KEY));
    if (Number.isFinite(stored) && stored >= 0 && stored <= 1) {
      setVolumeState(stored);
      audio.volume = stored;
    } else {
      audio.volume = 0.8;
    }

    const onTime = () => setProgress(audio.currentTime);
    const onMeta = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onError = () => {
      setIsPlaying(false);
      toast("This stream could not be played", {
        description: "The source may have expired. Try another track or reload.",
        tone: "error",
      });
    };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("durationchange", onMeta);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);

    return () => {
      audio.pause();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("durationchange", onMeta);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------- load track ------------------------------ */
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    if (!current.audioUrl) {
      setIsPlaying(false);
      return;
    }
    audio.src = current.audioUrl;
    audio.currentTime = 0;
    setProgress(0);
    setDuration(current.duration || 0);
    audio.play().then(
      () => setIsPlaying(true),
      () => setIsPlaying(false),
    );
  }, [current?.id, current?.audioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    if (isPlaying) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, [isPlaying, current]);

  const advance = useCallback(
    (direction: 1 | -1, fromEnded = false) => {
      const snapshot = stateRef.current;
      const total = snapshot.queue.length;
      if (!total) return;
      const audio = audioRef.current;
      if (direction === -1 && audio && audio.currentTime > 4) {
        audio.currentTime = 0;
        return;
      }
      if (snapshot.shuffle && direction === 1) {
        if (total === 1) {
          if (audio) audio.currentTime = 0;
          return;
        }
        let candidate = snapshot.index;
        while (candidate === snapshot.index) {
          candidate = Math.floor(Math.random() * total);
        }
        setIndex(candidate);
        setIsPlaying(true);
        return;
      }
      const nextIndex = snapshot.index + direction;
      if (nextIndex >= 0 && nextIndex < total) {
        setIndex(nextIndex);
        setIsPlaying(true);
        return;
      }
      if (nextIndex >= total) {
        if (snapshot.repeat === "all") {
          setIndex(0);
          setIsPlaying(true);
          return;
        }
        if (fromEnded) {
          const seed = snapshot.current;
          setIsPlaying(false);
          if (seed?.id) {
            apiGet<{ tracks: Track[] }>(`/api/catalog/recommendations/${encodeURIComponent(seed.id)}`)
              .then((data) => {
                const fresh = data.tracks.filter((track) => !snapshot.queue.some((item) => item.id === track.id));
                if (!fresh.length) return;
                setQueue((currentQueue) => [...currentQueue, ...fresh]);
                setIndex((currentIndex) => currentIndex + 1);
                setIsPlaying(true);
                toast("Infinite Radio is on", { description: `Queued ${fresh.length} similar tracks.` });
              })
              .catch(() => undefined);
          }
          return;
        }
        setIndex(total - 1);
      }
    },
    [toast],
  );

  const advanceRef = useRef(advance);
  const repeatRef = useRef(repeat);

  useEffect(() => {
    advanceRef.current = advance;
  }, [advance]);

  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      if (repeatRef.current === "one") {
        audio.currentTime = 0;
        void audio.play();
        return;
      }
      advanceRef.current(1, true);
    };
    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, []);

  /* ---------------------------- recent / history --------------------------- */
  useEffect(() => {
    if (!current || !isPlaying || !current.audioUrl) return;
    if (recordedRef.current.has(current.id)) return;
    recordedRef.current.add(current.id);
    apiSend("/api/library/history", "POST", current).catch(() => undefined);
  }, [current, isPlaying]);

  /* --------------------------------- actions -------------------------------- */
  const play = useCallback(
    (track: Track, context?: Track[]) => {
      if (!track.audioUrl) {
        toast("No playable stream for this track", {
          description: "The catalog did not return an audio URL for this song.",
          tone: "error",
        });
        return;
      }
      const list = context && context.length ? context : [track];
      const found = list.findIndex((item) => item.id === track.id);
      setQueue(list);
      setIndex(found >= 0 ? found : 0);
      setIsPlaying(true);
    },
    [toast],
  );

  const playQueue = useCallback(
    (tracks: Track[], startIndex = 0) => {
      const playable = tracks.filter((track) => Boolean(track.audioUrl));
      if (!playable.length) {
        toast("Nothing playable in this list", { tone: "error" });
        return;
      }
      const safeIndex = Math.min(Math.max(startIndex, 0), playable.length - 1);
      setQueue(playable);
      setIndex(safeIndex);
      setIsPlaying(true);
    },
    [toast],
  );

  const toggle = useCallback(() => {
    if (!current) return;
    if (!current.audioUrl) {
      toast("No playable stream for this track", { tone: "error" });
      return;
    }
    setIsPlaying((value) => !value);
  }, [current, toast]);

  const next = useCallback(() => advance(1, false), [advance]);
  const prev = useCallback(() => advance(-1, false), [advance]);

  const seek = useCallback((value: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
    audio.currentTime = safe;
    setProgress(safe);
  }, []);

  const setVolume = useCallback((value: number) => {
    const safe = Math.min(1, Math.max(0, value));
    setVolumeState(safe);
    setMuted(safe === 0);
    if (audioRef.current) {
      audioRef.current.volume = safe;
      audioRef.current.muted = false;
    }
    window.localStorage.setItem(VOLUME_KEY, String(safe));
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((value) => {
      const nextValue = !value;
      if (audioRef.current) audioRef.current.muted = nextValue;
      return nextValue;
    });
  }, []);

  const removeFromQueue = useCallback((targetIndex: number) => {
    setQueue((currentQueue) => {
      if (currentQueue.length <= 1) return currentQueue;
      const nextQueue = currentQueue.filter((_, position) => position !== targetIndex);
      setIndex((currentIndex) => {
        if (targetIndex < currentIndex) return currentIndex - 1;
        if (targetIndex === currentIndex) return Math.min(currentIndex, nextQueue.length - 1);
        return currentIndex;
      });
      return nextQueue;
    });
  }, []);

  const clearQueue = useCallback(() => {
    setQueue((currentQueue) => (currentQueue.length ? [currentQueue[Math.min(index, currentQueue.length - 1)]] : []));
    setIndex(0);
  }, [index]);

  const refreshFavorites = useCallback(() => {
    apiGet<{ tracks: Track[] }>("/api/library/favorites")
      .then((data) => {
        setFavoriteIds(new Set(data.tracks.map((track) => track.id)));
        setFavoritesVersion((value) => value + 1);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshFavorites();
  }, [refreshFavorites]);

  const toggleFavorite = useCallback(
    (track: Track) => {
      const exists = favoriteIds.has(track.id);
      setFavoriteIds((currentSet) => {
        const nextSet = new Set(currentSet);
        if (exists) nextSet.delete(track.id);
        else nextSet.add(track.id);
        return nextSet;
      });
      setFavoritesVersion((value) => value + 1);
      const request = exists
        ? apiSend(`/api/library/favorites?trackId=${encodeURIComponent(track.id)}`, "DELETE")
        : apiSend("/api/library/favorites", "POST", track);
      request
        .then(() => {
          toast(exists ? "Removed from Liked Songs" : "Added to Liked Songs", {
            description: track.title,
            tone: exists ? "info" : "success",
          });
        })
        .catch((error: unknown) => {
          setFavoriteIds((currentSet) => {
            const nextSet = new Set(currentSet);
            if (exists) nextSet.add(track.id);
            else nextSet.delete(track.id);
            return nextSet;
          });
          toast("Could not update Liked Songs", {
            description: error instanceof Error ? error.message : undefined,
            tone: "error",
          });
        });
    },
    [favoriteIds, toast],
  );

  const setSleepMinutes = useCallback(
    (minutes: number | null) => {
      setSleepMinutesState(minutes);
      setSleepDeadline(minutes ? Date.now() + minutes * 60_000 : null);
      if (minutes) toast(`Sleep timer set for ${minutes} min`, { description: "Playback pauses automatically." });
    },
    [toast],
  );

  useEffect(() => {
    if (!sleepDeadline) return;
    const timer = window.setInterval(() => {
      if (Date.now() >= sleepDeadline) {
        setIsPlaying(false);
        setSleepMinutesState(null);
        setSleepDeadline(null);
        toast("Sleep timer finished", { description: "Playback paused." });
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [sleepDeadline, toast]);

  /* ------------------------------ shortcuts -------------------------------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        if (event.key === "Escape") target?.blur();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.querySelector<HTMLInputElement>("[data-search-input]")?.focus();
        return;
      }
      switch (event.key) {
        case " ":
          event.preventDefault();
          toggle();
          break;
        case "ArrowRight":
          if (event.altKey) {
            window.history.forward();
            break;
          }
          event.preventDefault();
          seek((audioRef.current?.currentTime ?? 0) + 5);
          break;
        case "ArrowLeft":
          if (event.altKey) {
            window.history.back();
            break;
          }
          event.preventDefault();
          seek((audioRef.current?.currentTime ?? 0) - 5);
          break;
        case "ArrowUp":
          event.preventDefault();
          setVolume(volume + 0.05);
          break;
        case "ArrowDown":
          event.preventDefault();
          setVolume(volume - 0.05);
          break;
        case "m":
        case "M":
          toggleMute();
          break;
        case "n":
        case "N":
          next();
          break;
        case "l":
        case "L":
          setNowPlayingOpen((value) => !value);
          break;
        case "Escape":
          setNowPlayingOpen(false);
          setQueueOpen(false);
          setAddToPlaylistTrack(null);
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [next, seek, setVolume, toggle, toggleMute, volume]);

  useEffect(() => {
    document.title = current ? `${current.title} · ${current.artist} — MusicAPI` : "MusicAPI — The music experience, reimagined";
  }, [current]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      current,
      queue,
      index,
      isPlaying,
      progress,
      duration,
      volume,
      muted,
      shuffle,
      repeat,
      sleepMinutes,
      favoriteIds,
      favoritesVersion,
      nowPlayingOpen,
      queueOpen,
      addToPlaylistTrack,
      play,
      playQueue,
      toggle,
      next,
      prev,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle: () => setShuffle((v) => !v),
      cycleRepeat: () => setRepeat((mode) => (mode === "off" ? "all" : mode === "all" ? "one" : "off")),
      removeFromQueue,
      clearQueue,
      openNowPlaying: () => setNowPlayingOpen(true),
      closeNowPlaying: () => setNowPlayingOpen(false),
      updateQueueOpen: setQueueOpen,
      toggleFavorite,
      isFavorite: (id: string) => favoriteIds.has(id),
      refreshFavorites,
      openAddToPlaylist: (track: Track) => setAddToPlaylistTrack(track),
      closeAddToPlaylist: () => setAddToPlaylistTrack(null),
      setSleepMinutes,
    }),
    [
      addToPlaylistTrack,
      clearQueue,
      current,
      duration,
      favoriteIds,
      favoritesVersion,
      index,
      isPlaying,
      muted,
      next,
      nowPlayingOpen,
      play,
      playQueue,
      prev,
      progress,
      queue,
      queueOpen,
      refreshFavorites,
      removeFromQueue,
      repeat,
      seek,
      setSleepMinutes,
      setVolume,
      shuffle,
      sleepMinutes,
      toggle,
      toggleFavorite,
      toggleMute,
      volume,
    ],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext);
  if (!context) throw new Error("usePlayer must be used inside PlayerProvider");
  return context;
}
