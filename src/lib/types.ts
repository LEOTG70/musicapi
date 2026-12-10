export type Track = {
  id: string;
  title: string;
  artist: string;
  artistIds: string[];
  album: string;
  albumId: string;
  cover: string;
  duration: number;
  audioUrl: string;
  language: string;
  year: string;
  playCount: number;
  hasLyrics: boolean;
};

export type AlbumCard = {
  id: string;
  title: string;
  cover: string;
  artist: string;
  year: string;
  songCount: number;
  language: string;
};

export type ArtistCard = {
  id: string;
  name: string;
  image: string;
  role: string;
};

export type PlaylistCard = {
  id: string;
  title: string;
  cover: string;
  songCount: number;
  owner: string;
  description: string;
};

export type SearchBundle = {
  query: string;
  songs: Track[];
  albums: AlbumCard[];
  artists: ArtistCard[];
  playlists: PlaylistCard[];
  counts: { songs: number; albums: number; artists: number; playlists: number };
};

export type AlbumDetail = {
  album: AlbumCard;
  tracks: Track[];
};

export type PlaylistDetail = {
  playlist: PlaylistCard;
  tracks: Track[];
};

export type ArtistDetail = {
  artist: ArtistCard & { bio: string; followers: string; verified: boolean };
  tracks: Track[];
  albums: AlbumCard[];
};

export type DiscoverData = {
  trending: Track[];
  newReleases: Track[];
  playlists: PlaylistCard[];
  charts: PlaylistCard[];
  artists: ArtistCard[];
};

export type LocalPlaylist = {
  id: number;
  name: string;
  description: string;
  cover: string;
  trackCount: number;
  createdAt: string;
};

export type LyricsPayload = {
  found: boolean;
  plain: string;
  synced: { time: number; text: string }[];
  source: string;
  instrumental: boolean;
};
