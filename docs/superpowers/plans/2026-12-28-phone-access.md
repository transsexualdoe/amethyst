# Phone Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play the music files on the PC from a phone on the same home network.

**Architecture:** The main process runs an HTTP server that turns requests into web `Request`s for one pure handler, `answerPhone`. That handler checks who is asking and passes songs and covers to the existing `answerFileRequest`. A second small React page is built next to the app's page.

**Tech Stack:** Node `http`, Electron `Tray` and `powerSaveBlocker`, React, Zustand, Tailwind, `qrcode-generator` (new, exact version, the only new dependency).

**Spec:** `docs/superpowers/specs/2026-12-28-phone-access-design.md`

## Global Constraints

- Off by default. Port `47800`. Code: 8 characters, once, 5 minutes, replaced after 5 wrong tries. Key: 32 random bytes; only its SHA-256 is saved.
- No path, and no `amethyst-files:` address, is ever sent to a phone.
- Haptic devices stop when the window closes, also into the tray. Phones never reach haptics or Discord.
- Test profiles live in temp folders. Tests listen on `127.0.0.1` with port `0`.
- No Claude attribution in commits. Never commit `scripts/updater.cs`. Commit only this work's files, and only with the user's go-ahead.
- Another session is changing `index.ts`, `ipc.ts`, `schemas.ts`, `bridge.ts`, `preload/index.ts` and `create-stores.ts` (lyrics). Start Task 4 only when that is committed.

## Review Focus

- A phone is removed or access is turned off mid-song: the transfer ends (Task 3).
- The phone skips or drops off mid-song: the file is closed, nothing is logged as an error (Task 3).
- The PC's address changes while Settings is open: the QR code follows (Task 4).
- The window is closed into the tray and opened again: library, web player, haptics and plugins work as after a start (Task 5).
- A song cannot play on this phone: it says so and goes on, but stops after one round of the queue (Task 6).

---

### Task 1: Who may connect

**Files:** Create `src/main/phone/network.ts`, `src/main/phone/pairing.ts`. Test `tests/unit/main/phone/network.test.ts`, `pairing.test.ts`.

**Interfaces — produces:**
- `isHomeAddress(address: string | undefined): boolean`
- `homeAddresses(interfaces: ReturnType<typeof networkInterfaces>): string[]`
- `isOwnHost(host: string | undefined, addresses: string[], port: number): boolean`
- `interface PairedPhone { id: string; name: string; pairedAt: string; lastSeenAt: string }`
- `class Pairing { static open(path): Promise<Pairing>; code(): { text: string; expiresAt: number }; pair(code: string, userAgent: string): Promise<string | null>; check(key: string | undefined): string | null; phones: PairedPhone[]; remove(id): Promise<void>; settled(): Promise<void> }` (`pair` returns the key, `check` the phone's ID)

- [ ] Tests, network: `192.168.1.5`, `10.0.0.2`, `172.16.0.1`, `172.31.255.1`, `127.0.0.1`, `::1` and `::ffff:192.168.1.5` are home; `172.32.0.1`, `8.8.8.8`, `100.64.0.1`, `2001:db8::1`, `''` and `undefined` are not. `homeAddresses` leaves out internal and IPv6 ones, and puts `192.168.*` first. `isOwnHost` takes `192.168.1.5:47800` when that address is ours, and refuses `evil.example:47800`, another port and `undefined`.
- [ ] Tests, pairing (fake clock): a code works once; not after 5 minutes; not after 5 wrong tries, even if right; lower case and spaces are fine; codes hold no `0 O 1 I L`. The saved file does not contain the key. A key still works after reopening, and not after `remove`. `iPhone` and `Android` in the user agent give the names *iPhone* and *Android phone*, anything else *Phone*.
- [ ] Watch them fail, implement (`JsonFile` for `phones.json`, `timingSafeEqual` for hashes), watch them pass.

### Task 2: What a phone sees

**Files:** Create `src/shared/phone.ts`, `src/main/phone/library.ts`. Test `tests/unit/main/phone/library.test.ts`.

**Interfaces — produces:**
- `interface PhoneTrack { id; title; artist; album; albumArtist?; albumId?; trackNumber?; discNumber?; durationMs; dateAdded?; cover?: string }`
- `interface PhonePlaylist { id; name; trackIds: string[]; leftOut: number }`
- `interface PhoneLibrary { tracks: PhoneTrack[]; playlists: PhonePlaylist[] }`
- `phoneLibrary(tracks: Track[], playlists: LocalPlaylist[]): PhoneLibrary`

`id` has no `file:` prefix; the song is at `/song/<id>`. `cover` keeps `{w}`: `/cover/<id>?v=…&size={w}` for pictures on the PC, the web address for those found online.

- [ ] Tests: both kinds of cover; a playlist with one file, one Apple song and one deleted file gives one ID and `leftOut: 2`; the JSON contains neither `amethyst-files` nor a backslash.
- [ ] Watch them fail, implement, watch them pass.

### Task 3: The server

**Files:** Create `src/main/phone/answer.ts`, `src/main/phone/server.ts`. Modify `src/shared/csp.ts` (export `COVER_SITES`; add `phonePolicy()`: `'self'`, and covers for `img-src` only). Test `tests/unit/main/phone/answer.test.ts`, `server.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 and 2, `answerFileRequest`, `resolveAsset`, `contentType`.
- Produces: `answerPhone(request: Request, from: string | undefined, services: PhoneServices): Promise<Response>`; `class PhoneServer { constructor(services); listen(port, host?): Promise<number>; close(): Promise<void>; dropPhone(id): void }`

| Request | Without a key | With a key |
| --- | --- | --- |
| `GET /`, `/assets/*`, `/apple-touch-icon.png` | 200 | 200 |
| `POST /pair` with `{ "code": "…" }` | 204 with cookie, or 403 | same |
| `GET /library` | 401 | 200, `Cache-Control: no-store` |
| `GET`, `HEAD /song/<id>`, `/cover/<id>` | 401 | as `answerFileRequest` |
| Anything else | 404 | 404 |

- [ ] Tests, `answerPhone`: every cell above; 403 for `8.8.8.8` and for a foreign `Host`, before anything else; `/` sends `phone.html`, and `/index.html` is 404; `/assets/..%2f..%2fpackage.json` is 404; a pairing body over 1 KB is 413; a `POST /pair` whose `Origin` is not this server is 403; the cookie has `HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`.
- [ ] Tests, `PhoneServer` with real requests: `Range: bytes=2-5` gives 206 and those bytes; dropping the client mid-song closes the file and logs nothing; `dropPhone` and `close` end a running transfer; a taken port rejects with `EADDRINUSE`.
- [ ] Watch them fail, implement, watch them pass.

### Task 4: Settings and the QR code

**Files:** Create `src/main/phone/phone-access.ts`, `src/renderer/src/components/settings/phone-section.tsx`. Modify `settings.ts`, `settings-store.ts`, `schemas.ts`, `bridge.ts`, `preload/index.ts`, `ipc.ts`, `index.ts`, the settings store and dialog. Test `settings-store.test.ts`, `tests/e2e/phone.spec.ts`.

**Interfaces — produces:**
- `settings.phone: { enabled: boolean }`, `false` by default and in files from older versions
- `type PhoneReport = { state: 'off' } | { state: 'failed'; reason: string } | { state: 'on'; address: string | null; code: string; expiresAt: number; phones: PairedPhone[] }`
- `class PhoneAccess { configure({ enabled }): void; report: PhoneReport; removePhone(id): Promise<void>; newCode(): void; dispose(): Promise<void> }`; it looks at the addresses every 10 s, renews a code that ran out, and holds `powerSaveBlocker.start('prevent-app-suspension')` for 15 minutes after the last song request
- Channels `phoneStatus`, `removePhone`, `newPhoneCode`. `AMETHYST_PHONE_PORT` and `AMETHYST_PHONE_HOST` are read only when not packaged, for tests.

Copy: title **Phone access**; *Play the music files on this PC from your phone, on the same Wi-Fi. Only turn this on in a network you trust.* Under the code: *Scan this with your phone's camera, or open `<address>` and enter `<code>`.* Without a network: *This PC is not connected to a network.* Port taken: *Another program uses port 47800.*

- [ ] App tests: off at first and nothing listens; turning it on shows address and code; pairing with that code over HTTP lists the phone; *Remove* turns its next request into 401; turning it off refuses connections; it is on again after a restart, and the phone still paired.
- [ ] Watch them fail, implement, watch them pass.

### Task 5: Staying in the tray

**Files:** Create `src/main/tray.ts`. Modify `src/main/index.ts`: everything from `createMainWindow` to `haptics.watch` moves into `openWindow(): void`, which `start`, the tray and `second-instance` call. Test `tests/e2e/phone.spec.ts`.

- [ ] App tests: with access off, closing quits. With it on, closing keeps `/library` answering, stops Intiface devices, and clears Discord; a second start opens the window again, the library is there and a song plays; *Quit* ends the process.
- [ ] Watch them fail, implement (`window-all-closed` quits unless access is on; `closed` also runs `presence.publish(null)` and clears the current lyrics), watch them pass.

### Task 6: The phone page

**Files:** Create `src/renderer/phone.html`, `src/renderer/phone/` (`main.tsx`, `app.tsx`, `api.ts`, `player.ts`, `store.ts`, `views/`). Modify `electron.vite.config.ts` (second input), `tsconfig.web.json`. Test `tests/unit/renderer/phone/player.test.ts`, `tests/e2e/phone.spec.ts` (Chromium page at 390 × 844 against the app's server).

**Interfaces — produces:** `class PhonePlayer { play(queue: PhoneTrack[], index: number); toggle(); next(); previous(); seek(seconds); shuffle: boolean; repeat: 'off' | 'one' | 'all' }` around one `<audio>` element. The next song is set inside the `ended` handler, because a locked phone may not run anything later.

- [ ] Unit tests: next, previous (starts over after 3 s), shuffle keeps the current song, all three repeats, a song that fails is skipped with a message, and a queue where all fail stops after one round; Media Session gets title, artist, cover, position and handlers.
- [ ] App tests: opening the QR address pairs and removes the code from the address bar; a wrong code says so and can be typed again; search, an album and a playlist with left-out songs; a song plays and moves on by itself; seeking works; 401 while in use leads back to the code; no sideways scrolling at 320 px.
- [ ] Watch them fail, implement, watch them pass. Look at screenshots of each view.

### Task 7: Finish

- [ ] README: a *Your phone* section with setup and the limits from the spec; the structure list; the port.
- [ ] Unit tests, lint, build and all app tests.
- [ ] Try it with a real phone: Windows' network question, scanning, 3 songs in a row with the screen locked, lock-screen buttons, seeking, adding to the home screen. No test covers these.
