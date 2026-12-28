# Amethyst: easier for everyone

**Why.** Amethyst will be advertised in Meta's apps to people from young adults to boomers. A first-time user should understand it without help and be able to read it. Approved by the user on 2026-12-28: all four changes below, to be made after the other sessions have finished.

## Goals

1. Text is comfortable to read, and can be made bigger or smaller.
2. The first start asks one thing: where the music is.
3. What can be done is visible: no action needs a right-click, and the main buttons have words.
4. Settings shows everyday choices in plain words. Technical ones are out of the way.

## Not this time

- A new look. The classic iTunes layout, including the column browser, stays.
- The phone page, the Android app and the website.
- Code signing or the Microsoft Store.

## Approaches

| | For | Against |
| --- | --- | --- |
| **Zoom the whole page (picked)** | Text, icons and click targets grow together; no layout rewrite | The window holds less, so the zoom is capped on small windows |
| Bigger font sizes only | Keeps the space | Fixed row and bar heights clip, and buttons stay small |
| A separate simple mode | Could be much simpler | Two interfaces to build and test |

## Design

### 1. Text size

- `appearance.textSize`: `normal` (100 %), `large` (115 %, the default, also for existing users), `larger` (130 %).
- The main process sets the page's zoom. It is capped so the page keeps at least 980 × 520 of its own pixels, and follows window resizes.
- *Settings → Display → Text size*, and Ctrl + plus, Ctrl + minus, Ctrl + 0 (back to Large).

### 2. First start

- Two choices: **Apple Music** and **Music on this computer**.
- The second offers **Use my Music folder** (Windows' own Music folder) and **Choose another folder…**.
- The developer token line leaves this screen. The token is entered under *Settings → Advanced*.
- The Discord question is asked only when Discord is running. Otherwise it waits for a later start, and Discord stays off.

### 3. Visible controls

- Every song row ends with a **⋯** button that opens the same menu as a right-click.
- **Lyrics** and **Up Next** show their names beside the icons, one above the other.
- **Settings** is a row with its name at the bottom of the sidebar.
- **Web Player** is called **Apple Music**. Without a developer token it needs no heading of its own, and the account row, which only opened it, goes. With a token, the sidebar already has an **Apple Music** group, so the entry inside it keeps the name Web Player.

### 4. Settings

- Order: Display, Your Music Files, Apple Music, Phone access, Discord, Lyrics, Advanced.
- **Advanced** is closed at first. It holds the developer token, the full-songs status, the Discord application ID, haptic devices and plugins.
- Plainer words. What is sent to other services stays stated.

## Safety

The haptics rules stay: the stop button is on every screen and in every dialog, whether Advanced is open or not.

## Known cost

The `android` branch changes several of the same files (settings, sidebar, song table). Merging it later will need care.
