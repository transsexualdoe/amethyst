# Your Mixes: playlists made from listening habits

**The user's words (2026-12-28):** "Add a smart playlist type of thing, which will generate playlists based off the user's listening habits, plan it, then implement it." The choices below were made by Claude on that instruction, and are open to change.

## Decided by the user since

- **It is a paid feature,** like phone access. Its code stays out of the public repository.
- **It works on the iPhone web app,** which is the phone page that Amethyst serves.
- **Phone plays and skips count,** for the mixes and for the play counts on the PC. Discord status is not affected.

Nothing paid may be about Apple Music, so mixes only hold the listener's own files.

## What it is

A page called **Your Mixes** in the sidebar, under Library. It shows playlists that Amethyst makes by itself:

| Mix | Holds | Appears once |
| --- | --- | --- |
| **On Repeat** | What was played most lately. Newer plays weigh more | 5 songs were each played twice in 30 days |
| **Your Favourites** | The most played songs of all time | 5 songs were each played twice, ever |
| **Your Top Artists** | Songs of the 8 most played artists, known and less known | There are 5 such songs |
| **Unplayed for You** | Songs never played or skipped, by artists and in genres the listener likes | There are 5 such songs |
| **Rediscover** | Played 3 times or more, but not for 60 days | There are 5 such songs |
| **Your Mornings / Afternoons / Evenings / Nights** | What is usually played at this time of day | 5 songs were played in this part of the day |
| **Jazz Mix** and so on, up to 3 | Favourites and less known songs of a favourite genre | 5 songs of that genre |

- Clicking a mix opens it like a playlist: Play, Shuffle, and **Save as Playlist**, which keeps a copy that no longer changes and can be edited.
- The chance picks change every day and stay the same within a day.
- The mixes are made afresh when the page is opened, not while a mix is being played, so a list never moves under the mouse.
- With too little to go on, the page says so in plain words.

## Approaches

| | For | Against |
| --- | --- | --- |
| **Ready-made mixes (picked)** | Nothing to set up. Fits "based on listening habits" | The listener cannot change the rules |
| Rules like in iTunes ("plays is greater than 5") | Precise | The listener does the work, and it does not learn habits |
| Similar songs from an online service or AI | Finds links between unknown songs | Sends listening habits away, costs money, needs the internet |

## How it works

**What is remembered.** Until now there were only totals (`plays.json`). New is `listening.json`: for each song, the times of its last 50 plays and how often it was skipped. It stays on this PC. Totals from before still count, as plays without a date.

**A skip** is moving to another song within 30 seconds of listening, before the middle of the song. Songs that never started do not count. Starting the same song again does not either.

**Liking a song** = each dated play counts 1, halving every 30 days, plus a quarter for each older play, and all of it shrinks with skips. An artist or genre is liked as much as its songs together.

**Which songs.** Only the listener's own files.

**Phone.** The main process makes the mixes for the phone, so they are there while the window is closed. The phone page uses the same rules for plays and skips as the PC, and reports them to `POST /heard`. That needs the pairing cookie and the page's own origin, takes at most 1 KiB, and only accepts songs in the library. The PC sets the time. An open window hears about it at once.

## Not this time

Rules of one's own, the Android app, plugins seeing the mixes.

## Tasks (test first in each)

1. **Remember** — `src/shared/listening.ts` (type, `withPlay`, `withSkip`), `Listening` in `src/main/storage/listening.ts`, skips in `src/shared/listen-tracker.ts` and `stores/player.ts`, `countSkip` through bridge, preload, `schemas.ts`, `ipc.ts`, `index.ts`.
2. **Make** — `src/shared/mixes/habits.ts` (what is liked), `pick.ts` (steady chance), `make-mixes.ts`.
3. **Show** — `stores/listening.ts`, `views/mixes.tsx`, `views/mix.tsx`, routes, sidebar entry, optional button in `Hero`.
4. **Phone** — `mixes` in `src/shared/phone.ts` and `src/main/phone/library.ts`, `/heard` in `src/main/phone/answer.ts`, reports in `src/renderer/phone/player.ts`, a Mixes tab.
5. **Check** — an app test that starts with a saved history, README, all tests, a look at the real page.

Other sessions have uncommitted work in this folder, so changes to files that already exist stay small, and nothing is committed without the user's word.
