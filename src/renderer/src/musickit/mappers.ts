import type { Artwork, Track } from '@shared/track';
import type { Collection } from './collections';
import type { Attributes, Resource } from './resources';
import type { MediaItemResource } from './types';

const SONG_TYPES = new Set(['songs', 'library-songs']);

export function trackFromResource(resource: Resource): Track {
  const attributes = resource.attributes ?? {};
  const source = resource.type.startsWith('library-') ? 'library' : 'catalog';
  const album = resource.relationships?.['albums']?.data?.[0];
  const libraryAlbumId = album?.type === 'library-albums' ? album.id : undefined;
  const catalogId = source === 'catalog' ? resource.id : text(attributes.playParams?.['catalogId']);

  return withoutBlanks({
    id: resource.id,
    source,
    catalogId,
    title: attributes.name || 'Unknown Song',
    artist: attributes.artistName || 'Unknown Artist',
    album: attributes.albumName ?? '',
    albumArtist: libraryAlbumId ? album?.attributes?.artistName : undefined,
    genre: firstGenre(attributes),
    durationMs: attributes.durationInMillis ?? 0,
    trackNumber: attributes.trackNumber,
    discNumber: attributes.discNumber,
    releaseDate: attributes.releaseDate,
    dateAdded: attributes.dateAdded ?? (libraryAlbumId ? album?.attributes?.dateAdded : undefined),
    artwork: attributes.artwork,
    explicit: attributes.contentRating === 'explicit',
    playParams: attributes.playParams,
    previewUrl: attributes.previews?.find((preview) => preview.url)?.url,
    url: attributes.url,
    libraryAlbumId,
  });
}

/** The songs in a list that may also hold music videos, which this app does not play. */
export function tracksFromResources(resources: readonly Resource[] | undefined): Track[] {
  return (resources ?? []).filter((resource) => SONG_TYPES.has(resource.type)).map(trackFromResource);
}

/**
 * What MusicKit needs to play a song without asking Apple about it again.
 * Everything is copied, because MusicKit deletes attributes from the items it
 * fails to play, and the same song may be queued twice.
 */
export function mediaItemResource(track: Track): MediaItemResource {
  return {
    id: track.id,
    type: track.source === 'library' ? 'library-songs' : 'songs',
    attributes: withoutBlanks({
      name: track.title,
      artistName: track.artist,
      albumName: track.album,
      durationInMillis: track.durationMs,
      genreNames: track.genre ? [track.genre] : [],
      contentRating: track.explicit ? 'explicit' : undefined,
      artwork: track.artwork && { ...track.artwork },
      playParams: track.playParams && { ...track.playParams },
      previews: track.previewUrl ? [{ url: track.previewUrl }] : undefined,
      url: track.url,
    }),
  };
}

/** Describes a song MusicKit chose itself, as it does while a station plays. */
export function trackFromMediaItem(item: MediaItemResource): Track {
  const attributes = item.attributes as Attributes;
  const isLibrary = attributes.playParams?.['isLibrary'] === true || item.type.startsWith('library-');
  return trackFromResource({ id: item.id, type: isLibrary ? 'library-songs' : 'songs', attributes });
}

export function collectionFromResource(resource: Resource): Collection | null {
  const attributes = resource.attributes ?? {};
  const base = {
    id: resource.id,
    source: resource.type.startsWith('library-') ? ('library' as const) : ('catalog' as const),
    artwork: attributes.artwork,
    url: attributes.url,
  };

  switch (resource.type) {
    case 'albums':
    case 'library-albums':
      return withoutBlanks({
        ...base,
        kind: 'album' as const,
        title: attributes.name || 'Unknown Album',
        artist: attributes.artistName || 'Unknown Artist',
        genre: firstGenre(attributes),
        trackCount: attributes.trackCount,
        releaseDate: attributes.releaseDate,
        dateAdded: attributes.dateAdded,
        explicit: attributes.contentRating === 'explicit',
      });
    case 'playlists':
    case 'library-playlists':
      return withoutBlanks({
        ...base,
        kind: 'playlist' as const,
        title: attributes.name || 'Untitled Playlist',
        curator: attributes.curatorName,
        description: plainText(attributes.description?.standard ?? attributes.description?.short),
        canEdit: resource.type === 'library-playlists' && attributes.canEdit === true,
      });
    case 'artists':
    case 'library-artists':
      return withoutBlanks({
        ...base,
        kind: 'artist' as const,
        title: attributes.name || 'Unknown Artist',
        genre: firstGenre(attributes),
      });
    case 'stations':
      return withoutBlanks({
        ...base,
        kind: 'station' as const,
        title: attributes.name || 'Station',
        subtitle: plainText(
          attributes.editorialNotes?.tagline ?? attributes.editorialNotes?.short ?? attributes.editorialNotes?.standard,
        ),
        live: attributes.isLive === true,
        playParams: attributes.playParams,
      });
    default:
      return null;
  }
}

export function collectionsFromResources(resources: readonly Resource[] | undefined): Collection[] {
  return (resources ?? []).map(collectionFromResource).filter((collection) => collection !== null);
}

/** The address of an artwork image at `size` pixels, or less if Apple has less. */
export function artworkUrl(artwork: Artwork | undefined, size: number): string | undefined {
  if (!artwork?.url) return undefined;
  const width = Math.min(size, artwork.width || size);
  const height = Math.min(size, artwork.height || size);
  return artwork.url
    .replace('{w}', String(width))
    .replace('{h}', String(height))
    .replace('{c}', 'bb')
    .replace('{f}', 'jpg');
}

/** Apple files most songs under a real genre and also under “Music”. */
function firstGenre(attributes: Attributes): string | undefined {
  return attributes.genreNames?.find((genre) => genre !== 'Music');
}

/** Apple's descriptions contain a little HTML. */
export function plainText(html: string | undefined): string | undefined {
  if (!html) return undefined;
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
  return text?.trim() || undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Drops properties that are `undefined`, to keep the cached library small. */
function withoutBlanks<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}
