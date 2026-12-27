# Web Player and Own Files: Design and Plan

**Goal:** Amethyst is useful without a paid Apple developer account: through Apple's own web player, and with the listener's own music files.

**Request:** "Do both. Trial the web player first, then add your own files beside it."

## What the trial showed (2026-12-27, no account)

- `https://music.apple.com` runs in a `<webview>` with a storage partition of its own. Widevine starts, and previews play.
- `MusicKit.getInstance()` on the page tells the song, state, position, volume, shuffle and repeat, and takes commands.
- `currentPlaybackTime` is rounded to seconds. The page's `<audio>` element has the exact time.
- Dialogs of the app are drawn above a `<webview>`, so the stop button stays reachable. Music goes on while the view is hidden.
- Not testable without an account: signing in, and full songs (they probably need the castLabs signature).

## Approaches

| Approach | Trade-off |
| --- | --- |
| `<webview>` inside the page (**chosen**) | Dialogs, menus and messages appear above it. Needs strict rules when it attaches |
| `WebContentsView` over the page | Covers every dialog and the stop button; would have to be hidden each time |
| A second window | No shared player bar |

## Parts

- **Deck** (`renderer/src/player/deck.ts`): one `MusicPlayer` made of three. Playing on one stops the others.
  - `apple`: `PlayerController` on MusicKit, with a developer token (as before)
  - `files`: `PlayerController` on `FileMusic`, which offers the part of MusicKit the controller uses, on an `<audio>` element
  - `web`: `WebEngine`, fed by the main process
- **Web player** (`main/web-player/`): rules for the view, reading its state several times a second, commands.
- **Files** (`main/files/`): chosen folders, tags, an index on disk, and the `amethyst-files:` protocol for songs and covers.

## Constraints

- The web view gets no preload, no Node, no bridge. Main frame: Apple sites only. Other links open in the browser.
- What the page says is untrusted: checked with zod, cut to length, links limited to Apple's hosts.
- Never read, log or store the page's tokens.
- Only files in the index are served, by ID, never by path.
- Haptics: every stop rule also holds for both new sources, including a crash or hang of the web view.
- Discord gets no artwork link for own files, and never a path.
- One queue holds either Apple songs or files, not both.

## Review focus

1. A song is started in the web view while a file plays, or the reverse: exactly one keeps playing.
2. A drive with music is unplugged: its songs stay listed, and playing one explains the problem.
3. Files without tags, with damaged tags, or in a format Chromium cannot play.
4. Volume or mute changed inside Apple's page: the bar follows, and mute stops the devices.
5. The computer is offline when the web player opens: a message with a way to try again.

## Order

- [x] Deck and web engine, with unit tests
- [x] Web view: rules, state, commands; e2e against a stand-in page
- [x] Discord, haptics, media keys for the web player
- [x] Files: scan, index, protocol, playback, library, settings
- [x] Welcome page instead of the token wall
- [x] All checks, live check, README
