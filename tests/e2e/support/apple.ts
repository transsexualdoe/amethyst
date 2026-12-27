import type { BrowserContext, Route } from '@playwright/test';
import { type ApiResource, createTone, createWorld, drawCover, genres, PREVIEWS, type World } from './music';

export interface AppleRequest {
  method: string;
  /** Path and query. */
  path: string;
  body: unknown;
  developerToken: string | undefined;
  userToken: string | undefined;
}

export interface AppleOptions {
  world?: World;
  hasSubscription?: boolean;
  previewSeconds?: number;
  /** Milliseconds before the API answers. */
  delayMs?: number;
}

const API = 'https://api.music.apple.com';
const USER_TOKEN = 'test-user-token';

/**
 * Stands in for Apple's servers. MusicKit itself is the real one from Apple;
 * nothing the app sends to Apple during a test leaves this computer.
 */
export class FakeApple {
  readonly world: World;
  readonly requests: AppleRequest[] = [];
  /** Addresses that were blocked because nothing here answers them. */
  readonly blocked: string[] = [];
  /** Set to `decline` or `close` to act out other endings of the sign-in window. */
  signIn: 'accept' | 'decline' | 'close' = 'accept';
  rejectsDeveloperToken = false;
  isOffline = false;
  lrclib: ((url: URL) => object | null) | null = null;
  readonly #options: AppleOptions;
  readonly #tone: Buffer;

  constructor(options: AppleOptions = {}) {
    this.#options = options;
    this.world = options.world ?? createWorld();
    this.#tone = createTone(options.previewSeconds ?? 30);
  }

  /** The API calls to a path, without the ones before it. */
  calls(method: string, pathStart: string): AppleRequest[] {
    return this.requests.filter((request) => request.method === method && request.path.startsWith(pathStart));
  }

  async attach(context: BrowserContext): Promise<void> {
    await context.route(/^https:/, (route) => this.#answer(route));
  }

  async #answer(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    if (this.isOffline) return route.abort('internetdisconnected');
    if (url.host === 'js-cdn.music.apple.com') return route.continue();
    if (url.origin === API) return this.#answerApi(route, url);
    if (url.host.endsWith('.mzstatic.com')) {
      const name = url.pathname.split('/').at(-2) ?? '';
      return route.fulfill({ contentType: 'image/svg+xml', body: drawCover(name) });
    }
    if (url.href.startsWith(PREVIEWS)) return this.#answerAudio(route);
    if (url.host === 'authorize.music.apple.com') return this.#answerSignIn(route);
    if (url.host === 'lrclib.net' && this.lrclib) {
      const lyrics = this.lrclib(url);
      const headers = { 'access-control-allow-origin': '*' };
      return lyrics
        ? route.fulfill({ json: lyrics, headers })
        : route.fulfill({ status: 404, json: { code: 404, name: 'TrackNotFound' }, headers });
    }
    this.blocked.push(url.origin + url.pathname);
    return route.abort('blockedbyclient');
  }

  /** Media elements ask for parts of a file, and need them in order to seek. */
  async #answerAudio(route: Route): Promise<void> {
    const size = this.#tone.length;
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '');
    const from = Number(range?.[1] ?? 0);
    const to = range?.[2] ? Number(range[2]) : size - 1;
    await route.fulfill({
      status: range ? 206 : 200,
      contentType: 'audio/wav',
      headers: {
        'accept-ranges': 'bytes',
        'access-control-allow-origin': '*',
        ...(range && { 'content-range': `bytes ${from}-${to}/${size}` }),
      },
      body: this.#tone.subarray(from, to + 1),
    });
  }

  /** Speaks to MusicKit the way Apple's sign-in page does. */
  async #answerSignIn(route: Route): Promise<void> {
    const message = { jsonrpc: '2.0', id: 1, method: 'authorize', params: [USER_TOKEN, '0', 'cid'] };
    const actions = {
      accept: `opener.postMessage(${JSON.stringify(message)}, '*'); setTimeout(() => window.close(), 50);`,
      decline: `opener.postMessage(${JSON.stringify({ ...message, method: 'decline', params: [] })}, '*'); setTimeout(() => window.close(), 50);`,
      close: 'window.close();',
    };
    await route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Sign in</title>
        <p id="bridge"></p>
        <button id="continue">Continue</button>
        <script>
          document.getElementById('bridge').textContent = 'amethyst' in window ? 'exposed' : 'hidden';
          document.getElementById('continue').onclick = () => { ${actions[this.signIn]} };
        </script>`,
    });
  }

  async #answerApi(route: Route, url: URL): Promise<void> {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': request.headers()['origin'] ?? '*',
      'access-control-allow-headers': '*, authorization, media-user-token, content-type, music-user-token',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });

    const headers = await request.allHeaders();
    const body = request.postData();
    this.requests.push({
      method: request.method(),
      path: decodeURIComponent(url.pathname + url.search),
      body: body ? (JSON.parse(body) as unknown) : null,
      developerToken: headers['authorization'],
      userToken: headers['media-user-token'] ?? headers['music-user-token'],
    });
    if (this.#options.delayMs) await new Promise((resolve) => setTimeout(resolve, this.#options.delayMs));
    if (this.rejectsDeveloperToken) return route.fulfill({ status: 401, headers: cors, body: '' });

    const isPersonal = url.pathname.startsWith('/v1/me');
    const isSignedIn = (headers['media-user-token'] ?? headers['music-user-token']) === USER_TOKEN;
    if (isPersonal && !isSignedIn) return route.fulfill({ status: 403, headers: cors, json: { errors: [] } });

    const answer = this.#find(request.method(), url, body ? JSON.parse(body) : null);
    if (answer === null) {
      return route.fulfill({ status: 404, headers: cors, json: { errors: [{ status: '404', title: 'Not Found' }] } });
    }
    return route.fulfill({ status: request.method() === 'GET' ? 200 : 201, headers: cors, json: answer });
  }

  #find(method: string, url: URL, body: unknown): object | null {
    const { world } = this;
    const path = url.pathname.replace(/^\/v1/, '').replace(/^\/catalog\/\w+/, '/catalog');
    const query = url.searchParams;
    if (method !== 'GET') return this.#change(method, path, body);

    const fixed: Record<string, () => object> = {
      '/storefronts/us': () => ({ data: [{ id: 'us', type: 'storefronts', attributes: { name: 'United States' } }] }),
      '/me/storefront': () => ({ data: [{ id: 'us', type: 'storefronts', attributes: { name: 'United States' } }] }),
      '/me/account': () => ({
        data: [],
        meta: { subscription: { active: this.#options.hasSubscription ?? true, storefront: 'us' } },
      }),
      '/me/recent/played': () => ({ data: world.albums.slice(2, 8) }),
      '/me/history/heavy-rotation': () => ({ data: world.playlists.slice(0, 3) }),
      '/me/recommendations': () => ({
        data: [
          recommendation('Made for You', world.playlists),
          recommendation('Because You Like The Beacons', world.albums.slice(4)),
        ],
      }),
      '/me/recent/radio-stations': () => ({ data: world.stations.slice(4, 6) }),
      '/me/library/songs': () => pageOf(world.librarySongs, query),
      '/me/library/albums': () => pageOf(world.libraryAlbums, query),
      '/me/library/playlists': () => pageOf(world.libraryPlaylists, query),
      '/catalog/charts': () => ({
        results: {
          songs: [{ chart: 'most-played', name: 'Top Songs', data: this.#chart(query.get('genre')) }],
          albums: [{ chart: 'most-played', name: 'Top Albums', data: world.albums }],
          playlists: [{ chart: 'most-played', name: 'Top Playlists', data: world.playlists }],
        },
      }),
      '/catalog/genres': () => ({ data: [{ id: '34', type: 'genres', attributes: { name: 'Music' } }, ...genres] }),
      '/catalog/stations': () => ({
        data: query.has('filter[identity]') ? [world.stations[3]] : world.stations.slice(0, 3),
      }),
      '/catalog/station-genres': () => ({ data: genres.map((genre) => ({ ...genre, type: 'station-genres' })) }),
      '/catalog/search': () => ({ results: this.#search(query.get('term') ?? '') }),
    };
    if (fixed[path]) return fixed[path]();

    const [, scope, ...rest] = path.split('/');
    const [kind, id = '', view] = scope === 'me' ? rest.slice(1) : rest;
    if (kind === 'station-genres') return { data: world.stations.slice(3) };
    if (view?.includes('lyrics')) return null;
    const lists: Record<string, ApiResource[]> =
      scope === 'me'
        ? { songs: world.librarySongs, albums: world.libraryAlbums, playlists: world.libraryPlaylists }
        : { songs: world.songs, albums: world.albums, playlists: world.playlists, artists: world.artists };
    const resource = lists[kind ?? '']?.find((candidate) => candidate.id === id);
    if (!resource) return null;
    if (view === 'tracks') {
      const tracks =
        kind === 'playlists'
          ? (world.playlistSongs.get(id) ?? [])
          : lists['songs']!.filter((song) => song.attributes['albumName'] === resource.attributes['name']);
      return tracks.length > 0 ? pageOf(tracks, query) : null;
    }
    if (kind === 'artists') return { data: [this.#artistPage(resource)] };
    if (kind === 'songs') return { data: [this.#songPlaces(resource)] };
    if (kind === 'albums' && scope !== 'me') {
      const others = world.albums.filter((album) => album.id !== id).slice(0, 5);
      const views = { 'related-albums': { attributes: { title: 'You Might Also Like' }, data: others } };
      return { data: [{ ...resource, views }] };
    }
    return { data: [resource] };
  }

  #change(method: string, path: string, body: unknown): object | null {
    const { world } = this;
    if (method === 'POST' && path === '/me/library') return {};
    if (method === 'POST' && path.startsWith('/me/stations/next-tracks/')) return { data: world.songs.slice(8, 18) };
    if (method === 'POST' && path === '/me/library/playlists') {
      const { attributes, relationships } = body as {
        attributes: { name: string };
        relationships?: { tracks?: { data: { id: string }[] } };
      };
      const id = `p.new${world.libraryPlaylists.length}`;
      const playlist = {
        id,
        type: 'library-playlists',
        attributes: { ...attributes, canEdit: true, playParams: { id, kind: 'playlist', isLibrary: true } },
      };
      world.libraryPlaylists.push(playlist);
      world.playlistSongs.set(id, this.#songsById(relationships?.tracks?.data ?? []));
      return { data: [playlist] };
    }
    const added = /^\/me\/library\/playlists\/([^/]+)\/tracks$/.exec(path);
    if (method === 'POST' && added) {
      const songs = this.#songsById((body as { data: { id: string }[] }).data);
      world.playlistSongs.set(added[1]!, [...(world.playlistSongs.get(added[1]!) ?? []), ...songs]);
      return {};
    }
    return null;
  }

  #songsById(items: { id: string }[]): ApiResource[] {
    return items.flatMap(({ id }) =>
      this.world.librarySongs.filter((song) => song.id === id || song.id === `i.${id}`).slice(0, 1),
    );
  }

  #chart(genreId: string | null): ApiResource[] {
    const genre = genres.find(({ id }) => id === genreId)?.attributes.name;
    const songs = genre
      ? this.world.songs.filter((song) => (song.attributes['genreNames'] as string[]).includes(genre))
      : this.world.songs.filter((_song, index) => index % 4 === 0);
    return songs.slice(0, 50);
  }

  #search(term: string): object {
    const matches = (list: ApiResource[]) => {
      const text = term.toLowerCase();
      const data = list.filter(({ attributes }) =>
        `${String(attributes['name'])} ${String(attributes['artistName'] ?? '')}`.toLowerCase().includes(text),
      );
      return data.length > 0 ? { data: data.slice(0, 25) } : undefined;
    };
    const { songs, albums, artists, playlists, stations } = this.world;
    return {
      songs: matches(songs),
      albums: matches(albums),
      artists: matches(artists),
      playlists: matches(playlists),
      stations: matches(stations),
    };
  }

  #artistPage(artist: ApiResource): ApiResource {
    const by = (list: ApiResource[]) => list.filter(({ attributes }) => attributes['artistName'] === artist.attributes['name']);
    const view = (title: string, data: ApiResource[]) => ({ attributes: { title }, data });
    return {
      ...artist,
      views: {
        'top-songs': view('Top Songs', by(this.world.songs)),
        'latest-release': view('Latest Release', by(this.world.albums).slice(0, 1)),
        'full-albums': view('Albums', by(this.world.albums)),
        'similar-artists': view('Similar Artists', this.world.artists.filter(({ id }) => id !== artist.id)),
      },
    };
  }

  #songPlaces(song: ApiResource): ApiResource {
    const albums = this.world.albums.filter((album) => album.attributes['name'] === song.attributes['albumName']);
    const artists = this.world.artists.filter((artist) => artist.attributes['name'] === song.attributes['artistName']);
    return { ...song, relationships: { albums: { data: albums }, artists: { data: artists } } };
  }
}

function pageOf(list: ApiResource[], query: URLSearchParams): object {
  const limit = Number(query.get('limit') ?? 25);
  const offset = Number(query.get('offset') ?? 0);
  const data = list.slice(offset, offset + limit);
  return { data, meta: { total: list.length }, ...(offset + limit < list.length && { next: 'more' }) };
}

function recommendation(title: string, contents: ApiResource[]): object {
  return {
    id: title,
    type: 'personal-recommendation',
    attributes: { title: { stringForDisplay: title }, resourceTypes: ['albums'] },
    relationships: { contents: { data: contents } },
  };
}
