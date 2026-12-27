import type { Track } from '@shared/track';
import type { AppleMusicApi } from './api';
import type { Album, Artist, Collection, Playlist, Station } from './collections';
import { MusicError, musicError } from './errors';
import { collectionFromResource, collectionsFromResources, plainText, tracksFromResources } from './mappers';
import type { Resource, ResourceList, View } from './resources';

export interface Shelf {
  title: string;
  items: Collection[];
}

export interface BrowsePage {
  songs: { title: string; tracks: Track[] } | null;
  shelves: Shelf[];
}

export interface Genre {
  id: string;
  name: string;
}

export interface RadioPage {
  live: Station[];
  personal: Station | null;
  recent: Station[];
  genres: Genre[];
}

export interface SearchPage {
  songs: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
  stations: Station[];
}

export interface AlbumPage {
  album: Album;
  tracks: Track[];
  notes?: string;
  artistId?: string;
  shelves: Shelf[];
}

export interface PlaylistPage {
  playlist: Playlist;
  tracks: Track[];
}

export interface ArtistPage {
  artist: Artist;
  topSongs: Track[];
  latest: Album | null;
  shelves: Shelf[];
}

type Source = 'catalog' | 'library';
type ChartResults = Record<string, { name?: string; data?: Resource[] }[] | undefined>;
type SearchResults = Record<string, { data?: Resource[] } | undefined>;

const SEARCH_LIMIT = 25;
const RECENT_TYPES = 'albums,library-albums,playlists,library-playlists,stations';
const ALBUM_VIEWS = ['other-versions', 'related-albums', 'appears-on'];
const ARTIST_VIEWS = [
  'full-albums',
  'singles',
  'live-albums',
  'compilation-albums',
  'featured-playlists',
  'appears-on-albums',
  'similar-artists',
];

/** Everything the browsing pages show, each as one call. */
export class Catalog {
  readonly #api: AppleMusicApi;
  readonly #storefront: () => string;

  constructor(options: { api: AppleMusicApi; storefront: () => string }) {
    this.#api = options.api;
    this.#storefront = options.storefront;
  }

  async home(signal?: AbortSignal): Promise<{ shelves: Shelf[] }> {
    const [played, heavy, recommended] = await Promise.allSettled([
      this.#api.get('/v1/me/recent/played', { types: RECENT_TYPES, limit: 10 }, signal),
      this.#api.get('/v1/me/history/heavy-rotation', { limit: 10 }, signal),
      this.#api.get('/v1/me/recommendations', undefined, signal),
    ]);
    if (played.status === 'rejected' && heavy.status === 'rejected' && recommended.status === 'rejected') {
      throw played.reason;
    }
    const recommendations = recommended.status === 'fulfilled' ? (recommended.value.data ?? []) : [];
    return {
      shelves: shelvesOf([
        ['Recently Played', listOf(played)],
        ['Heavy Rotation', listOf(heavy)],
        ...recommendations.map((recommendation): [string | undefined, Resource[] | undefined] => [
          recommendation.attributes?.title?.stringForDisplay,
          recommendation.relationships?.['contents']?.data,
        ]),
      ]),
    };
  }

  async browse(genreId?: string, signal?: AbortSignal): Promise<BrowsePage> {
    const { results = {} } = await this.#api.get<{ results?: ChartResults }>(
      this.#path('charts'),
      { types: 'songs,albums,playlists', genre: genreId, limit: 50, with: 'dailyGlobalTopCharts,cityCharts' },
      signal,
    );
    const songs = results['songs']?.[0];
    const tracks = tracksFromResources(songs?.data);
    const charts = ['albums', 'playlists', 'dailyGlobalTopCharts', 'cityCharts'].flatMap((key) => results[key] ?? []);
    return {
      songs: tracks.length > 0 ? { title: songs?.name ?? 'Top Songs', tracks } : null,
      shelves: shelvesOf(charts.map((chart) => [chart.name, chart.data])),
    };
  }

  async genres(signal?: AbortSignal): Promise<Genre[]> {
    return genresOf(await this.#api.get(this.#path('genres'), undefined, signal)).filter(({ name }) => name !== 'Music');
  }

  async radio(options: { signedIn: boolean }, signal?: AbortSignal): Promise<RadioPage> {
    const { signedIn } = options;
    const stations = this.#path('stations');
    const none: Promise<ResourceList> = Promise.resolve({});
    const [live, personal, recent, genres] = await Promise.allSettled([
      this.#api.get(stations, { 'filter[featured]': 'apple-music-live-radio' }, signal),
      signedIn ? this.#api.get(stations, { 'filter[identity]': 'personal' }, signal) : none,
      signedIn ? this.#api.get('/v1/me/recent/radio-stations', { limit: 10 }, signal) : none,
      this.#api.get(this.#path('station-genres'), { limit: 100 }, signal),
    ]);
    if (live.status === 'rejected' && genres.status === 'rejected') throw live.reason;
    const mine = collectionsOf(listOf(personal), 'station')[0] ?? null;
    return {
      live: collectionsOf(listOf(live), 'station'),
      personal: mine,
      recent: collectionsOf(listOf(recent), 'station').filter(({ id }) => id !== mine?.id),
      genres: genres.status === 'fulfilled' ? genresOf(genres.value) : [],
    };
  }

  async stationsIn(genreId: string, signal?: AbortSignal): Promise<Station[]> {
    const path = this.#path(`station-genres/${genreId}/stations`);
    return collectionsOf((await this.#api.get(path, { limit: 50 }, signal)).data, 'station');
  }

  async search(term: string, signal?: AbortSignal): Promise<SearchPage> {
    const { results = {} } = await this.#api.get<{ results?: SearchResults }>(
      this.#path('search'),
      { term: tidyTerm(term), types: 'songs,albums,artists,playlists,stations', limit: SEARCH_LIMIT },
      signal,
    );
    return {
      songs: tracksFromResources(results['songs']?.data),
      albums: collectionsOf(results['albums']?.data, 'album'),
      artists: collectionsOf(results['artists']?.data, 'artist'),
      playlists: collectionsOf(results['playlists']?.data, 'playlist'),
      stations: collectionsOf(results['stations']?.data, 'station'),
    };
  }

  async album(id: string, source: Source, signal?: AbortSignal): Promise<AlbumPage> {
    if (source === 'library') {
      const path = `/v1/me/library/albums/${id}`;
      const [details, tracks] = await Promise.all([this.#one(path, undefined, signal), this.#tracks(path, signal)]);
      return { album: expect(details, 'album'), tracks, shelves: [] };
    }

    const path = this.#path(`albums/${id}`);
    const details = await this.#one(path, { include: 'tracks,artists', views: ALBUM_VIEWS.join() }, signal);
    const included = details.relationships?.['tracks'];
    const notes = plainText(details.attributes?.editorialNotes?.standard ?? details.attributes?.editorialNotes?.short);
    const artistId = details.relationships?.['artists']?.data?.[0]?.id;
    return {
      album: expect(details, 'album'),
      tracks: included?.next ? await this.#tracks(path, signal) : tracksFromResources(included?.data),
      ...(notes && { notes }),
      ...(artistId && { artistId }),
      shelves: shelvesOfViews(details.views, ALBUM_VIEWS),
    };
  }

  async playlist(id: string, source: Source, signal?: AbortSignal): Promise<PlaylistPage> {
    const path = source === 'library' ? `/v1/me/library/playlists/${id}` : this.#path(`playlists/${id}`);
    const [details, tracks] = await Promise.all([this.#one(path, undefined, signal), this.#tracks(path, signal)]);
    return { playlist: expect(details, 'playlist'), tracks };
  }

  async artist(id: string, signal?: AbortSignal): Promise<ArtistPage> {
    const views = ['top-songs', 'latest-release', ...ARTIST_VIEWS].join();
    const details = await this.#one(this.#path(`artists/${id}`), { views }, signal);
    return {
      artist: expect(details, 'artist'),
      topSongs: tracksFromResources(details.views?.['top-songs']?.data),
      latest: collectionsOf(details.views?.['latest-release']?.data, 'album')[0] ?? null,
      shelves: shelvesOfViews(details.views, ARTIST_VIEWS),
    };
  }

  /** The songs of an album or playlist, for playing it without opening its page. */
  tracksOf(collection: Album | Playlist, signal?: AbortSignal): Promise<Track[]> {
    const kind = collection.kind === 'album' ? 'albums' : 'playlists';
    const { id, source } = collection;
    return this.#tracks(source === 'library' ? `/v1/me/library/${kind}/${id}` : this.#path(`${kind}/${id}`), signal);
  }

  /** The catalogue pages a song belongs to. Uploaded songs have none. */
  async placeOf(track: Track, signal?: AbortSignal): Promise<{ albumId?: string; artistId?: string }> {
    if (!track.catalogId) return {};
    const song = await this.#one(this.#path(`songs/${track.catalogId}`), { include: 'albums,artists' }, signal);
    const albumId = song.relationships?.['albums']?.data?.[0]?.id;
    const artistId = song.relationships?.['artists']?.data?.[0]?.id;
    return { ...(albumId && { albumId }), ...(artistId && { artistId }) };
  }

  async addToLibrary(ids: { songs?: string[]; albums?: string[]; playlists?: string[] }): Promise<void> {
    const parameters = Object.fromEntries(
      Object.entries(ids)
        .filter(([, list]) => list.length > 0)
        .map(([type, list]) => [`ids[${type}]`, list.join()]),
    );
    await this.#api.send('POST', '/v1/me/library', undefined, parameters);
  }

  #path(rest: string): string {
    return `/v1/catalog/${this.#storefront()}/${rest}`;
  }

  async #one(path: string, parameters?: Record<string, string>, signal?: AbortSignal): Promise<Resource> {
    const resource = (await this.#api.get(path, parameters, signal)).data?.[0];
    if (!resource) throw musicError('not-found');
    return resource;
  }

  async #tracks(path: string, signal?: AbortSignal): Promise<Track[]> {
    const resources = await emptyIfMissing(this.#api.all(`${path}/tracks`, { ...(signal && { signal }) }));
    return tracksFromResources(resources);
  }
}

/** Apple answers “not found” instead of an empty list, for example for a new playlist. */
export async function emptyIfMissing(list: Promise<Resource[]>): Promise<Resource[]> {
  try {
    return await list;
  } catch (error) {
    if (error instanceof MusicError && error.code === 'not-found') return [];
    throw error;
  }
}

function tidyTerm(term: string): string {
  return term.trim().replace(/\s+/g, ' ');
}

function listOf(result: PromiseSettledResult<ResourceList>): Resource[] {
  return result.status === 'fulfilled' ? (result.value.data ?? []) : [];
}

function genresOf(list: ResourceList): Genre[] {
  return (list.data ?? []).map(({ id, attributes }) => ({ id, name: attributes?.name ?? '' })).filter(({ name }) => name);
}

function shelvesOf(shelves: [title: string | undefined, resources: Resource[] | undefined][]): Shelf[] {
  return shelves
    .map(([title, resources]) => ({ title: title || 'More', items: collectionsFromResources(resources) }))
    .filter(({ items }) => items.length > 0);
}

function shelvesOfViews(views: Record<string, View | undefined> | undefined, names: readonly string[]): Shelf[] {
  return shelvesOf(names.map((name) => [views?.[name]?.attributes?.title, views?.[name]?.data]));
}

function collectionsOf<K extends Collection['kind']>(resources: Resource[] | undefined, kind: K) {
  return collectionsFromResources(resources).filter(
    (collection): collection is Extract<Collection, { kind: K }> => collection.kind === kind,
  );
}

function expect<K extends Collection['kind']>(resource: Resource, kind: K): Extract<Collection, { kind: K }> {
  const collection = collectionFromResource(resource);
  if (collection?.kind !== kind) throw musicError('not-found');
  return collection as Extract<Collection, { kind: K }>;
}
