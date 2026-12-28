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

## Easy to see and use

Text and buttons are large from the start. *Settings → Display → Text size* offers Normal, Large and Larger, and a small window is enlarged less, so that everything still fits. Every song has a **⋯** button with all it can do, so nothing needs a right-click. What hardly anyone needs is under *Settings → Advanced*.

## Install

Download `Amethyst-Setup-….exe` from the [latest release](../../releases/latest) and open it. You need Windows 10 or 11, 64-bit.

The installer has no paid code-signing certificate, so Windows may warn about an unknown publisher. To check that your download is the published file, compare its SHA-256 with the one in the `.sha256` file of the same release:

```powershell
Get-FileHash .\Amethyst-Setup-1.0.2.exe -Algorithm SHA256
```

The first start downloads Widevine, the DRM component, from Google.

## Android

There is also an app for Android phones. It plays the music files on the phone, with the same library, covers, lyrics, playlists, Up Next and name cleaner. Music goes on with the screen off, and the lock screen and headphones control it.

1. Copy `Amethyst-….apk` to the phone and open it there. You need Android 8 or newer.
2. Android warns about apps from outside the Play Store. Allow the app you opened it with to install apps, if it asks.
3. Open Amethyst, tap *Add a Folder…* and allow it to see your music.

- **Not in it yet:** Apple Music, Discord, plugins and haptic devices.
- **Playlists** stay on the phone. They are not shared with the PC.
- **Hold a song** for its menu. In Up Next, drag songs by the dots.
- It needs a current *Android System WebView* (version 120 or newer), which the Play Store updates by itself.
- It has only been tested on a virtual phone with Android 16 so far.

## Run it from source

You need Windows 10 or 11 and [Node.js](https://nodejs.org) 22.12 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

The first start downloads Widevine, the DRM component, from Google. Then choose where your music is:

- **Apple Music** opens Apple's web player. Sign in there. Apple's page handles the sign-in, and Amethyst never reads your password.
- **Music on this computer** takes your Windows Music folder with one click, or asks for another folder. Folders inside it are included, and new files are found at every start. You can add more under *Settings → Your Music Files*.

If you do not want the web player, turn it off under *Settings → Apple Music*. That hides it everywhere and ends its music. Your sign-in there is kept for when you turn it on again.

The rest is optional.

### Your phone

Stream music files from this PC in a browser on your iPhone or Android phone. The files stay on the PC. Phone access is off by default.

1. Connect the phone and PC to the same trusted home network. In Amethyst, open *Settings → Phone access* and turn it on. If Windows asks, allow access on **Private networks** only.
2. Scan the QR code with the phone’s camera. You can also open the address shown in Settings and type the eight-character code. Each code works once and expires in five minutes.
3. Browse Songs, Albums, Artists, Playlists or [Mixes](#playlists-made-for-you). Search or tap a song to play it. Tap the player at the bottom to seek, shuffle, repeat or open your queue. Use the phone's volume buttons.

The browser remembers this PC. Bookmark the page or add it to your home screen. If the shortcut opens in a separate browser, enter a fresh code there. To disconnect a phone, choose *Remove* beside its name in Settings. Turning phone access off stops all transfers and keeps the list of paired phones.

Keep the PC on, awake and running Amethyst. Closing its window stops desktop playback and leaves Amethyst in the system tray while phone access is on. Choose *Open Amethyst* to return or *Quit* to stop sharing. Amethyst prevents automatic sleep for 15 minutes after each song request. The screen can still turn off.

- **Privacy.** Amethyst uses unencrypted HTTP on TCP port `47800`. Someone watching traffic on the network could see your music or the cookie that grants access. Only use a network you trust. Do not forward the port on your router. Album art found online loads from the cover provider.
- **Connection.** If Settings lists several addresses, try another and scan again. If the PC's address changes, scan the new QR code. Guest Wi-Fi often blocks connections between devices. Phone access only works on the local network.
- **Playback.** MP3 and M4A usually work. Some browsers, especially on iPhone, may skip Ogg, Opus or WebA files. Lock-screen controls and playing the next song with the screen locked depend on the browser and phone.
- **Library.** The phone can only browse and play. Playlists show how many entries were left out, including Apple Music songs and files no longer in the library. Your phone has its own queue. Playing on it leaves desktop playback and Discord status alone. Songs you play there add to the play counts on the PC.

### Missing details of your own files

If a file lacks its artist, album, genre, year or cover, Amethyst looks for them with Apple's public song search. Downloads from SoundCloud, whose names end in a number such as `[2082129306]`, get the cover of their upload. Covers that neither has come from [MusicBrainz](https://musicbrainz.org) and its Cover Art Archive. None of them needs a key or account.

- **How it works.** It searches with the tags there are, or with the file name if there are none. `Artist - Title.mp3` works best. A result only counts if the title matches, and the artist, album, folder name or length does too. Otherwise the song stays as it is.
- **Decorated names.** Names of files without tags are shown without their ornaments. When a row of them divides a name, as in `ARTIST ⊹₊ ˚‧︵‿₊୨ ᰔ ୧₊‿︵‧ ˚ ₊⊹ TITLE ⊹₊ ˚‧ anything else`, the first part is the artist, the second is the title, and the rest is dropped. The files themselves stay as they are.
- **What is sent.** The title, artist, album or file name of songs with missing details, and your country, go to itunes.apple.com. For downloads from SoundCloud, the number goes to soundcloud.com. The title and artist of songs that still have no cover go to musicbrainz.org. Covers are loaded from where they were found whenever they are shown.
- **What changes.** Only what Amethyst shows. Your files are never changed, and tags they already have always win.
- **How long it takes.** Covers from SoundCloud take a little under a second each, newest songs first. MusicBrainz is asked last, about once a second. Apple allows about 20 searches a minute. Songs without an artist come first, and songs of one album usually share a search. It runs in the background and goes on at the next start.
- **When it is wrong.** Choose *Remove Found Details* from the song's **⋯** menu. *Look Up Details* in the same menu tries again.

It is on by default. *Settings → Your Music Files → Look up missing details* turns it off, and keeps what was already found.

### Dates and details from iTunes

*Recently Added* groups your music by date: today, yesterday, the last 3 days, and so on back to single years. A file only has the date it came to this PC. If you had the song in iTunes, Amethyst can use the date from there:

1. In iTunes, choose *File → Library → Export Library* to get an XML file.
2. In Amethyst, choose it under *Settings → Your Music Files → iTunes library*.

Songs are recognised by title, artist and length, so the files can be anywhere and have any name. The library also fills in a missing artist, album, genre and year. Amethyst keeps a copy, so you can delete the XML file. Nothing in it is sent anywhere, except that searches for missing details use the names it filled in.

### Playlists made for you

*Your Mixes* in the sidebar holds playlists that Amethyst makes from what you listen to:

| Mix | What is in it |
| --- | --- |
| On Repeat | What you played most in the last 30 days |
| Your Mornings, Afternoons, Evenings or Nights | What you usually play at this time of day |
| Your Top Artists | Songs of the artists you play most |
| Unplayed for You | Songs you have not played yet, by artists and in genres you like |
| Jazz Mix, Folk Mix and so on | Your three favourite genres |
| Rediscover | Songs you played often, but not in the last 60 days |
| Your Favourites | Your most played songs of all time |

A mix appears once there are five songs for it. Most change every day. *Save as Playlist* keeps a copy that stays as it is and that you can edit.

- **What it learns from.** Songs you hear at least half of, when you play them, and songs you skip within 30 seconds. Plays that Amethyst counted before it had mixes help too.
- **Which songs.** Only your own files, never songs from Apple Music.
- **On your phone.** With [phone access](#your-phone), the same mixes are under *Mixes* on the phone. Songs you play or skip there count too. Tap the refresh button there to bring the mixes up to date.
- **Privacy.** This is kept in `listening.json` in the app's data folder and is never sent anywhere. To start over, close Amethyst and delete that file and `plays.json`, which holds the play counts.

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

There is nothing to set up. Amethyst asks once, at the first start with Discord open, whether to show your music on Discord. Nothing is shared before you say yes. Then, while Discord runs on the same PC, friends see "Listening to Amethyst" with the song. *Settings → Discord → Show what I'm listening to* changes your answer at any time. If nothing shows up in Discord, turn on *Share my activity* in its activity privacy settings. Covers stored in your own files are not shown there, because Discord can only load pictures from the web. Covers found online are.

Amethyst comes with its own Discord application ID, so that nobody has to make one. To show another name after "Listening to", make an application in the [Discord Developer Portal](https://discord.com/developers/applications) and copy its **Application ID** from *General Information*. Then choose *Settings → Advanced → Change…*, click through the warning and paste it, or put it in `.env` as `DISCORD_CLIENT_ID`. *Use Amethyst's* goes back.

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

## Plugins

> [!WARNING]
> Plugins are still in development. A plugin can break your copy of Amethyst, so that you have to install it again. Nobody checks plugins, so only use ones from people you trust.

Plugins add features, much like in Obsidian. They are off until you click through a warning under *Settings → Advanced → Use plugins*. Then:

1. Under *Import a plugin*, choose the zip file or the folder of the plugin.
2. Turn it on with its switch. Some have an *Options* button beside it.

**Ctrl + P** lists the commands of your plugins. To update a plugin, import the new version; it keeps its data. *Remove* moves a plugin and its data to the Recycle Bin.

**If Amethyst no longer works.** A plugin that hangs Amethyst while it starts is switched off at the next start. If something else is wrong, close Amethyst and start it without any plugins, then remove the one to blame:

```powershell
& "$env:LOCALAPPDATA\Programs\Amethyst\Amethyst.exe" --safe-mode
```

**Make your own.** One text file is enough, without any tools. The [guide for plugin authors](docs/plugins/README.md) starts with a plugin of ten lines and comes with a complete example.

## Haptic devices

Amethyst can make [buttplug.io](https://buttplug.io) devices follow the music. This is off until you turn it on.

1. Start the server in Intiface Central and connect your device there.
2. Turn on *Settings → Advanced → Haptic devices*. The address is only worth changing if Intiface runs elsewhere.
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

## Build the Android app

You need JDK 21 and the Android SDK, with `ANDROID_HOME` set to its folder.

```powershell
npm run build:android
```

```powershell
android\gradlew.bat -p android assembleDebug
```

The app is then in `android/app/build/outputs/apk/debug/`. It lies beside an installed Amethyst and does not touch its data.

`assembleRelease` makes the small, signed app. It reads the signing key from `.amethyst-signing/signing.properties` in your user folder, or from the file named in `AMETHYST_SIGNING`, with the lines `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. Keep the key safe and out of Git: phones only accept an update that is signed with the same key. Raise `versionCode` in `android/app/build.gradle.kts` with every release.

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Runs the app and reloads it as you edit |
| `npm run build`, then `npm start` | Runs the finished build |
| `npm run build:android` | Makes the page inside the Android app |
| `npm run package` | Makes a Windows installer in `dist/`, with a DRM signature if EVS is set up |
| `npx electron scripts/installer-art.mjs` | Draws the pictures of the installer again, after changing the icon or the script |
| `npm run token` | Makes an Apple developer token |
| `npm run drm:sign` | Signs the development copy of Electron |
| `npm test` | Unit tests |
| `npm run test:e2e` | Tests the built app; run `npm run build` first |
| `npm run typecheck`, `npm run lint` | Code checks |

The end-to-end tests load the real MusicKit, so they need the internet. Apple's servers, its web player and song search, Discord and Intiface are replaced by stand-ins, and no account is used.

An installed copy does not read `.env`. If you have a token, paste it once under *Settings → Advanced*.

## Shortcuts

| Keys | Action |
| --- | --- |
| Space | Play or pause |
| Ctrl + ← / → | Previous or next song |
| Ctrl + ↑ / ↓ | Volume |
| Ctrl + F | Search |
| Ctrl + , | Settings |
| Ctrl + plus / minus | Larger or smaller text |
| Ctrl + 0 | Back to large text |
| Ctrl + P | Commands of plugins, once they are allowed |
| Ctrl + Shift + I | Developer tools, once plugins are allowed |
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
- **Lyrics.** The app shows Apple's lyrics where the API provides them. *Settings → Lyrics → Find more lyrics online* also asks [LRCLIB](https://lrclib.net), a community collection. It is off by default, because it sends the song's title, artist, album and length to lrclib.net. Each song that plays is looked up, also while no lyrics are open. The lyrics of the current song are kept in `current-lyrics.json` in the app's data folder, where other programs on the PC, such as a Dynamic Island, can read them. The file is emptied when the music or the app stops.
- **Platforms.** Windows, and Android for your own files. A phone’s browser can also play the PC’s files (see *Your phone*). Nothing else is tested.

## Structure

```text
amethyst/
├─ .env.example              settings, with explanations
├─ electron.vite.config.ts   build setup
├─ electron-builder.yml      installer setup
├─ build/installer.nsh       look of the installer, with its pages in build/installer/
├─ build/                    app icon
├─ scripts/                  token maker and DRM signing
├─ docs/plugins/             guide for plugin authors, types and an example
├─ android/                  Android app: window, playback, files (Kotlin)
├─ src/
│  ├─ main/                  main process: window, security, DRM, IPC
│  │  ├─ discord/            Rich Presence: connection, activity, rate limit
│  │  ├─ files/              music folders, tags, missing details, sending songs to the page
│  │  ├─ phone/              home network server, pairing and read-only streaming
│  │  ├─ plugins/            importing plugins, which are on, sending them to the page
│  │  ├─ web-player/         Apple's web player: what it may do, reading and controlling it
│  │  ├─ haptics/            connection to Intiface, intensity limit, safety stops
│  │  └─ storage/            settings, playlists, listening history and tempos on disk
│  ├─ preload/               the only bridge between page and main process
│  ├─ shared/                types and rules used on both sides
│  │  └─ mixes/              playlists made from listening habits
│  ├─ renderer/phone/        phone browser library, queue and player
│  ├─ android/               runs the library of the main process inside the Android app
│  └─ renderer/src/
│     ├─ musickit/           MusicKit wrapper: player, catalogue, library
│     ├─ files/              player for files, their albums, media controls
│     ├─ player/             joins the three sources to one player
│     ├─ stores/             state (Zustand)
│     ├─ lyrics/             lyric formats and sources
│     ├─ plugins/            runs plugins, and what they can use
│     ├─ haptics/            sound analysis, tap tempo, patterns, choice of mode
│     ├─ app/                start-up, menus, actions, shortcuts
│     ├─ components/         player, library, playlists, settings, basics
│     ├─ views/              one file per page
│     ├─ hooks/  lib/        helpers
│     └─ styles/app.css      theme variables
└─ tests/                    unit and end-to-end tests
```

To change the colours, edit `--accent` and `--accent-deep` at the top of `src/renderer/src/styles/app.css`.
