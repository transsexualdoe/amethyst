// @ts-nocheck: runs inside the app's main process, before the app itself.
// Answers every request of Apple's web player with a small page of its own, so that no test reaches the live site.
// It also stands in for Apple's public song search, which knows only the songs a test puts in `itunesSongs`,
// and for SoundCloud, which knows the ones in `soundCloudSongs`, by number,
// and for MusicBrainz, which knows the recordings in `musicBrainzSongs`.
const { app, session } = require('electron');

const RATE = 8_000;
const SECONDS = 60;

function tone() {
  const file = Buffer.alloc(44 + RATE * SECONDS, 128);
  file.write('RIFF', 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE, 28);
  file.writeUInt16LE(1, 32);
  file.writeUInt16LE(8, 34);
  file.write('data', 36);
  file.writeUInt32LE(RATE * SECONDS, 40);
  for (let index = 44; index < file.length; index += 1) file[index] = 128 + Math.round(20 * Math.sin(index / 6));
  return file;
}

/** The parts of Apple's page Amethyst looks at, with a real sound behind them. */
const PAGE = `<!doctype html><title>Apple Music - Web Player</title>
<style>:root{--keyColor:#fff} body{background:#222;color:var(--keyColor)}</style>
<h1>Stand-in for Apple Music</h1>
<p id="bridge"></p>
<button id="one">Play One</button> <button id="two">Play Two</button> <button id="pause">Page Pause</button>
<button id="mute">Page Mute</button> <button id="hang">Hang</button>
<a href="https://example.com/outside">Outside</a> <a href="https://idmsa.apple.com/signin">Sign In Here</a>
<button id="popup">Sign In Window</button>
<audio id="sound" src="/tone.wav" preload="auto"></audio>
<script>
  document.getElementById('bridge').textContent = [typeof window.amethyst, typeof require, typeof process].join(' ');
  const sound = document.getElementById('sound');
  const songs = ['One', 'Two'].map((name, index) => ({
    id: String(100 + index), type: 'song', playbackType: 3,
    attributes: { name, artistName: 'Page Artist', albumName: 'Page Album', durationInMillis: 60000,
      url: 'https://music.apple.com/us/album/page/1?i=' + index,
      artwork: { url: 'https://is1-ssl.mzstatic.com/image/' + name + '/{w}x{h}bb.jpg', width: 600, height: 600 } },
  }));
  const music = {
    nowPlayingItem: undefined, shuffleMode: 0, repeatMode: 0,
    get playbackState() { return !this.nowPlayingItem ? 0 : sound.paused ? 3 : 2; },
    get currentPlaybackTime() { return Math.round(sound.currentTime); },
    get currentPlaybackDuration() { return 60; },
    get volume() { return sound.volume; },
    set volume(value) { sound.volume = value; },
    start(index) { this.nowPlayingItem = songs[index]; sound.currentTime = 0; return sound.play(); },
    play() { return sound.play(); },
    pause() { sound.pause(); },
    skipToNextItem() { return this.start(1); },
    skipToPreviousItem() { return this.start(0); },
    seekToTime(seconds) { sound.currentTime = seconds; },
  };
  window.MusicKit = { getInstance: () => music };
  const on = (id, run) => document.getElementById(id).addEventListener('click', run);
  on('one', () => music.start(0)); on('two', () => music.start(1)); on('pause', () => music.pause());
  on('mute', () => { sound.volume = 0; });
  on('hang', () => setTimeout(() => { const end = Date.now() + 4000; while (Date.now() < end); }));
  on('popup', () => window.open('https://idmsa.apple.com/window'));
</script>`;

const sound = tone();
globalThis.webPlayerRequests = [];
globalThis.webPlayerIsOffline = false;

globalThis.itunesSongs = [];
globalThis.itunesRequests = [];
globalThis.soundCloudSongs = {};
globalThis.soundCloudRequests = [];
globalThis.musicBrainzSongs = [];
globalThis.musicBrainzRequests = [];

app.whenReady().then(() => {
  session.fromPartition('song-details').protocol.handle('https', (request) => {
    if (new URL(request.url).hostname === 'soundcloud.com') {
      globalThis.soundCloudRequests.push({ url: request.url, cookie: request.headers.get('cookie') });
      const song = globalThis.soundCloudSongs[/tracks%2F(\d+)/.exec(request.url)?.[1]];
      return song ? Response.json(song) : new Response('', { status: 404 });
    }
    if (/musicbrainz|coverartarchive/.test(new URL(request.url).hostname)) {
      globalThis.musicBrainzRequests.push({ url: request.url, agent: request.headers.get('user-agent') });
      return Response.json({ recordings: globalThis.musicBrainzSongs });
    }
    globalThis.itunesRequests.push({ url: request.url, cookie: request.headers.get('cookie') });
    return Response.json({ results: globalThis.itunesSongs });
  });
  session.fromPartition('persist:apple-music').protocol.handle('https', (request) => {
    const url = new URL(request.url);
    globalThis.webPlayerRequests.push(url.origin + url.pathname);
    if (globalThis.webPlayerIsOffline) return Response.error();
    if (url.pathname === '/tone.wav') {
      const range = /bytes=(\d+)-(\d*)/.exec(request.headers.get('range') ?? '');
      const from = Number(range?.[1] ?? 0);
      const to = range?.[2] ? Number(range[2]) : sound.length - 1;
      return new Response(sound.subarray(from, to + 1), {
        status: range ? 206 : 200,
        headers: {
          'content-type': 'audio/wav',
          'accept-ranges': 'bytes',
          'content-length': String(to + 1 - from),
          ...(range && { 'content-range': `bytes ${from}-${to}/${sound.length}` }),
        },
      });
    }
    if (url.host === 'music.apple.com') return new Response(PAGE, { headers: { 'content-type': 'text/html' } });
    if (url.host === 'idmsa.apple.com') {
      return new Response('<!doctype html><title>Sign in</title><p>Apple sign-in</p>', { headers: { 'content-type': 'text/html' } });
    }
    return new Response('', { status: 404 });
  });
});
