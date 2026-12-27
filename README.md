# Amethyst

A desktop music player in the spirit of classic iTunes, for Apple Music and your own music files, with Discord Rich Presence. It is built with Electron, React, TypeScript, Vite, Tailwind CSS and Apple's MusicKit JS v3.

Not made or endorsed by Apple or Discord.

## Where the music comes from

You can use all three side by side. Only one plays at a time.

| | Web player | Your own files | Developer token |
| --- | --- | --- | --- |
| Costs | An Apple Music subscription | Nothing | A subscription and a paid [Apple Developer Program](https://developer.apple.com/programs/) membership |
| Looks like | Apple's website, in purple | Amethyst | Amethyst |
| Plays | All of Apple Music and your library there | MP3, M4A, AAC, FLAC, Ogg, Opus, WAV | All of Apple Music and your library there |
| Amethyst's playlists and Up Next | No, Apple's page has its own | Yes | Yes |
| Playback bar, media keys, Discord, haptics | Yes | Yes | Yes |

Without a subscription, Apple Music plays previews.

## Install

Download `Amethyst-Setup-….exe` from the [latest release](../../releases/latest) and open it. You need Windows 10 or 11, 64-bit.

The installer has no paid code-signing certificate, so Windows may warn about an unknown publisher. To check that your download is the published file, compare its SHA-256 with the one in the `.sha256` file of the same release:

```powershell
Get-FileHash .\Amethyst-Setup-1.0.1.exe -Algorithm SHA256
```

The first start downloads Widevine, the DRM component, from Google.

## Run it from source

You need Windows 10 or 11 and [Node.js](https://nodejs.org) 22.12 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

The first start downloads Widevine, the DRM component, from Google. Then choose where your music is:

- **On Apple Music** opens Apple's web player. Sign in there. Apple's page handles the sign-in, and Amethyst never reads your password.
- **On this PC** asks for a folder with music. Folders inside it are included, and new files are found at every start. You can add more under *Settings → Your Music Files*.

If you do not want the web player, turn it off under *Settings → Apple Music*. That hides it everywhere and ends its music. Your sign-in there is kept for when you turn it on again.

The rest is optional.

### Missing details of your own files

If a file lacks its artist, album, genre, year or cover, Amethyst looks for them with Apple's public song search. Downloads from SoundCloud, whose names end in a number such as `[2082129306]`, get the cover of their upload. Covers that neither has come from [MusicBrainz](https://musicbrainz.org) and its Cover Art Archive. None of them needs a key or account.

- **How it works.** It searches with the tags there are, or with the file name if there are none. `Artist - Title.mp3` works best. A result only counts if the title matches, and the artist, album, folder name or length does too. Otherwise the song stays as it is.
- **What is sent.** The title, artist, album or file name of songs with missing details, and your country, go to itunes.apple.com. For downloads from SoundCloud, the number goes to soundcloud.com. The title and artist of songs that still have no cover go to musicbrainz.org. Covers are loaded from where they were found whenever they are shown.
- **What changes.** Only what Amethyst shows. Your files are never changed, and tags they already have always win.
- **How long it takes.** Covers from SoundCloud take a little under a second each, newest songs first. MusicBrainz is asked last, about once a second. Apple allows about 20 searches a minute. Songs without an artist come first, and songs of one album usually share a search. It runs in the background and goes on at the next start.
- **When it is wrong.** Right-click the song and choose *Remove Found Details*. *Look Up Details* in the same menu tries again.

It is on by default. *Settings → Your Music Files → Look up missing details* turns it off, and keeps what was already found.

### Dates and details from iTunes

*Recently Added* groups your music by date: today, yesterday, the last 3 days, and so on back to single years. A file only has the date it came to this PC. If you had the song in iTunes, Amethyst can use the date from there:

1. In iTunes, choose *File → Library → Export Library* to get an XML file.
2. In Amethyst, choose it under *Settings → Your Music Files → iTunes library*.

Songs are recognised by title, artist and length, so the files can be anywhere and have any name. The library also fills in a missing artist, album, genre and year. Amethyst keeps a copy, so you can delete the XML file. Nothing in it is sent anywhere, except that searches for missing details use the names it filled in.

### Full songs from Apple Music

Apple only sends full songs to players with a valid DRM signature. castLabs, who make the Electron build used here, sign apps for free. This needs [Python](https://www.python.org) 3 and a free castLabs account. Your own files do not need it.

```powershell
python -m pip install --upgrade castlabs-evs
```

```powershell
python -m castlabs_evs.account signup
```

```powershell
npm run drm:sign
```

Run the last command again whenever `npm install` has replaced Electron.

### Discord status

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and choose **New Application**. Its name is what friends see after "Listening to".
2. Copy the **Application ID** from *General Information*.
3. Paste it into the app under *Settings → Discord*, or put it in `.env` as `DISCORD_CLIENT_ID`.

No bot, secret or uploaded picture is needed. If nothing shows up in Discord, turn on *Share my activity* in its activity privacy settings. Covers stored in your own files are not shown there, because Discord can only load pictures from the web. Covers found online are.

### Apple developer token

With a token, Apple Music plays in Amethyst's own pages instead of Apple's website.

1. Copy the example settings:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Sign in to the [Apple Developer account page](https://developer.apple.com/account). Copy your **Team ID** from *Membership details*.
3. Under *Certificates, Identifiers & Profiles → Identifiers*, add a **Media ID** and turn on **MusicKit** for it.
4. Under [*Keys*](https://developer.apple.com/account/resources/authkeys/list), add a key, turn on **Media Services**, and choose your Media ID under *Configure*.
5. Register the key. Copy its **Key ID** and download the `AuthKey_XXXXXXXXXX.p8` file. Apple lets you download it only once, so keep a safe copy.
6. Fill in these lines in `.env`. Write the path without quotation marks:

   ```ini
   APPLE_TEAM_ID=ABCDE12345
   APPLE_KEY_ID=XXXXXXXXXX
   APPLE_PRIVATE_KEY_PATH=C:/Keys/AuthKey_XXXXXXXXXX.p8
   ```

7. Make the token and save it to `.env`:

   ```powershell
   npm run token -- --write
   ```

8. Restart the app and click **Sign In** at the bottom left. Apple's own window opens for this, so the app never sees your password.

The token lasts 180 days. Run the same command again when Settings says it is running out. To paste a token into the app instead, run `npm run token` without `--write`.

The `.p8` file is a secret. Never commit it, share it, or paste it into the app.

## Haptic devices

Amethyst can make [buttplug.io](https://buttplug.io) devices follow the music. This is off until you turn it on.

1. Start the server in Intiface Central and connect your device there.
2. Turn on *Settings → Haptic devices*. The address is only worth changing if Intiface runs elsewhere.
3. Open the **Haptics** panel at the top right and choose what the devices follow:

| Mode | Follows |
| --- | --- |
| Sound | The bass, loudness or beat of what this PC plays |
| Tap Tempo | A pattern in time with the beat you tapped for the song. It stays aligned after pausing and seeking |
| Pattern | A pattern at its own speed |

If the sound cannot be captured, or a playing song stays silent for three seconds, Amethyst says so. It then uses the tapped tempo if the song has one, or else a pattern.

**Stopping.** The *Stop Devices* button is on every screen and in every dialog, and Ctrl + Shift + F12 works in other programs too. Devices also stop when you pause, mute, turn the volume down to nothing or quit, and when the page crashes or hangs or the connection is lost. After the stop button or a lost connection they stay still until you press *Resume*.

**Limit.** *Maximum intensity* starts at 50% and applies in every mode. Only outputs that vibrate, rotate or oscillate are used.

**Privacy.** Sound is captured only in Sound mode, while music plays and Intiface is connected. Only its loudness is used. It is never recorded, saved or sent, and none of this appears on Discord.

**Good to know**

- Sound mode hears everything this PC plays, not just Amethyst. Muting Windows silences it.
- It works with your own files and with previews. Whether Windows lets protected full songs be captured is not tested yet. To check, sign in, play a full song in Sound mode and see if the panel says *Following the sound* or that the song cannot be heard.
- A tempo tapped for a preview is kept apart from the one for the full song, because previews start elsewhere in the song.

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Runs the app and reloads it as you edit |
| `npm run build`, then `npm start` | Runs the finished build |
| `npm run package` | Makes a Windows installer in `dist/`, with a DRM signature if EVS is set up |
| `npx electron scripts/installer-art.mjs` | Draws the pictures of the installer again, after changing the icon or the script |
| `npm run token` | Makes an Apple developer token |
| `npm run drm:sign` | Signs the development copy of Electron |
| `npm test` | Unit tests |
| `npm run test:e2e` | Tests the built app; run `npm run build` first |
| `npm run typecheck`, `npm run lint` | Code checks |

The end-to-end tests load the real MusicKit, so they need the internet. Apple's servers, its web player and song search, Discord and Intiface are replaced by stand-ins, and no account is used.

An installed copy does not read `.env`. Paste the Application ID, and the token if you have one, into it once.

## Shortcuts

| Keys | Action |
| --- | --- |
| Space | Play or pause |
| Ctrl + ← / → | Previous or next song |
| Ctrl + ↑ / ↓ | Volume |
| Ctrl + F | Search |
| Ctrl + , | Settings |
| Alt + ← / → | Back or forward |
| Enter | Play the selected song |
| Delete | Remove the selected songs from a playlist |
| Ctrl + Shift + F12 | Stop all haptic devices, from any program |

Media keys work too.

## Limits

- **Web player.** Amethyst reads the current song from Apple's page. If Apple changes that page, the playback bar, Discord status and haptics may stop following it until Amethyst is updated. The page itself keeps working.
- **Your own files.** Playlists remember where a file is, so moving or renaming it breaks its entries. Songs on a drive that is not connected stay in the library. Songs that Apple does not sell, and files with neither tags nor a useful name, get no details. For a title without any other hint, Amethyst takes the best known song of the same length, which can be a different version or artist. A list with both files and Apple Music songs plays only the kind you started with.
- **Apple Music playlists**, with a developer token. Apple's API can create playlists and add songs, but not rename or delete playlists or remove songs. The app offers to make a copy on this PC, where everything works. Playlists on this PC are the default for new ones.
- **Plays** are counted by this app. Apple does not share its own counts.
- **Lyrics.** The app shows Apple's lyrics where the API provides them. *Settings → Lyrics* can turn on [LRCLIB](https://lrclib.net), a community collection. It is off by default, because it sends the song's title, artist, album and length to lrclib.net.
- **Platforms.** Only Windows is tested, and only a Windows installer is set up.

## Structure

```text
amethyst/
├─ .env.example              settings, with explanations
├─ electron.vite.config.ts   build setup
├─ electron-builder.yml      installer setup
├─ build/installer.nsh       look of the installer, with its pages in build/installer/
├─ build/                    app icon
├─ scripts/                  token maker and DRM signing
├─ src/
│  ├─ main/                  main process: window, security, DRM, IPC
│  │  ├─ discord/            Rich Presence: connection, activity, rate limit
│  │  ├─ files/              music folders, tags, missing details, sending songs to the page
│  │  ├─ web-player/         Apple's web player: what it may do, reading and controlling it
│  │  ├─ haptics/            connection to Intiface, intensity limit, safety stops
│  │  └─ storage/            settings, playlists, play counts and tempos on disk
│  ├─ preload/               the only bridge between page and main process
│  ├─ shared/                types and rules used on both sides
│  └─ renderer/src/
│     ├─ musickit/           MusicKit wrapper: player, catalogue, library
│     ├─ files/              player for files, their albums, media controls
│     ├─ player/             joins the three sources to one player
│     ├─ stores/             state (Zustand)
│     ├─ lyrics/             lyric formats and sources
│     ├─ haptics/            sound analysis, tap tempo, patterns, choice of mode
│     ├─ app/                start-up, menus, actions, shortcuts
│     ├─ components/         player, library, playlists, settings, basics
│     ├─ views/              one file per page
│     ├─ hooks/  lib/        helpers
│     └─ styles/app.css      theme variables
└─ tests/                    unit and end-to-end tests
```

To change the colours, edit `--accent` and `--accent-deep` at the top of `src/renderer/src/styles/app.css`.
