# Phone access: design

**Why.** Someone installs Amethyst, adds their music, and then plays it from their phone. The music stays on the PC.

## Goals

- *Settings → Phone access* turns it on and shows a QR code. Scanning it opens the library on the phone.
- The phone can search, browse songs, albums, artists and playlists on this PC, keep a queue, and play with the screen locked.
- It works on iPhone and Android without an app store, an account or a paid Apple membership.
- Only paired phones get in. Any of them can be removed.

## Not now

- Away from home. That comes later; see *Room for later*.
- Songs saved on the phone, controlling the PC's playback, editing playlists or details from the phone.
- Apple Music songs. They are copy-protected. Playlists leave them out and say how many.
- Play counts, Discord status and haptics for what the phone plays.

## Never

- Reachable from the internet, or on without being turned on.
- A phone that can change or delete a file, see a file's path, or reach a file that is not in the music library.

## Approaches

| | For | Against |
| --- | --- | --- |
| **Web page served by Amethyst (picked)** | One page for every phone, nothing to install, reuses the look and the code that sends files | Depends on what phone browsers allow in the background |
| Native apps | Best background playback, offline songs | Two more apps, app stores, a paid Apple membership |
| Speak an existing protocol such as Subsonic | Finished phone apps exist | Users must find and set up another app; not Amethyst's look |

## How it works

**Server.** A small HTTP server in the main process, on port 47800. It answers `GET` for the page, the library, songs and covers, and `POST` for pairing. Songs and covers go through the existing `answerFileRequest`, which only knows IDs of songs in the library. If the port is taken, Settings says so.

**Who gets in.** Four checks, in this order:

1. The other device has a home network address. Everything else is refused, even if a router forwards the port.
2. The `Host` header is an IP address of this PC. This stops websites that point their own name at the PC.
3. The page itself and pairing are open to the home network. They hold nothing personal.
4. The library, songs and covers need the cookie of a paired phone.

**Pairing.** The QR code holds the address and an 8-character code after `#`, so the code never appears in a request address. It works once and for five minutes. Five wrong tries replace it. The phone gets a random 256-bit key in an `HttpOnly`, `SameSite=Strict` cookie; the PC only keeps its SHA-256. The code can also be typed, because a page on an iPhone's home screen may not share cookies with Safari. Removing a phone, or turning phone access off, cuts it off at once, including a song that is still loading.

**Connection.** Plain HTTP. Browsers do not trust home-made certificates without a frightening warning. Someone already inside the home network who can listen in could therefore see the traffic. Settings says to use it on a trusted network only.

**Closing the window.** While phone access is on, closing the window leaves Amethyst in the tray, with *Open Amethyst* and *Quit*. The window really is closed, so music on the PC and haptic devices stop exactly as they do today, and the Discord status is cleared. With phone access off, closing quits, as now.

**Sleep.** While a phone has asked for a song in the last 15 minutes, the PC does not fall asleep by itself. The screen still may.

**Phone page.** A second, small page in the same build, sharing fonts, colours and icons. Tabs: Songs, Albums, Artists, Playlists, and search on top; a mini player that opens to a full one. Media Session gives the lock screen its title, cover and buttons. Volume is the phone's own.

## Known limits, to be told in the app or README

- The PC must be on, awake and running Amethyst.
- Windows asks once whether Amethyst may use the network. *Private networks* is needed.
- If the router gives the PC a new address, scan the code again.
- Guest Wi-Fi often keeps devices apart, and then nothing connects.
- Phones play `.mp3` and `.m4a`. An iPhone may refuse `.ogg`, `.opus` and `.weba`; the page then says so and goes on.

## Room for later

Which addresses may connect, and which names the PC answers to, are decided in one file (`network.ts`). Away access, for example through Tailscale, adds its address range there. The page, pairing and serving stay as they are.
