import type { Artwork } from '@shared/track';

interface CollectionBase {
  id: string;
  source: 'catalog' | 'library';
  title: string;
  artwork?: Artwork;
  url?: string;
}

export interface Album extends CollectionBase {
  kind: 'album';
  artist: string;
  genre?: string;
  trackCount?: number;
  releaseDate?: string;
  dateAdded?: string;
  explicit: boolean;
}

export interface Playlist extends CollectionBase {
  kind: 'playlist';
  curator?: string;
  description?: string;
  /** Whether Apple lets this account change it. */
  canEdit: boolean;
}

export interface Artist extends CollectionBase {
  kind: 'artist';
  genre?: string;
}

export interface Station extends CollectionBase {
  kind: 'station';
  subtitle?: string;
  live: boolean;
  playParams?: Record<string, unknown>;
}

/** Anything shown as a tile: it opens a page, or starts playing. */
export type Collection = Album | Playlist | Artist | Station;
