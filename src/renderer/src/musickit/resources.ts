import type { Artwork } from '@shared/track';

/**
 * Objects as the Apple Music API sends them. Every attribute is optional here,
 * because Apple leaves many out for uploaded or withdrawn music.
 */
export interface Resource<A = Attributes> {
  id: string;
  type: string;
  attributes?: A;
  relationships?: Record<string, { data?: Resource[]; next?: string } | undefined>;
  views?: Record<string, View | undefined>;
}

export interface View {
  attributes?: { title?: string };
  data?: Resource[];
  next?: string;
}

export interface Attributes {
  name?: string;
  /** Only recommendations have a title of this kind. */
  title?: { stringForDisplay?: string };
  artistName?: string;
  albumName?: string;
  curatorName?: string;
  durationInMillis?: number;
  genreNames?: string[];
  trackNumber?: number;
  trackCount?: number;
  discNumber?: number;
  releaseDate?: string;
  dateAdded?: string;
  contentRating?: string;
  artwork?: Artwork;
  playParams?: Record<string, unknown>;
  previews?: { url?: string }[];
  url?: string;
  canEdit?: boolean;
  isLive?: boolean;
  description?: { standard?: string; short?: string };
  editorialNotes?: { standard?: string; short?: string; tagline?: string };
}

export interface ResourceList {
  data?: Resource[];
  next?: string;
  meta?: { total?: number };
}
