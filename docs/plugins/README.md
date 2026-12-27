# Making plugins for Amethyst

A plugin is a folder with a little JavaScript. If you have made one for Obsidian, you will feel at home. You need no build tools, only a text editor.

> [!WARNING]
> Plugins are still in development. What is described here can change with any version of Amethyst, and a faulty plugin can break the copy of Amethyst it runs in. Try yours out with playlists you can do without.

- [Your first plugin](#your-first-plugin)
- [The manifest](#the-manifest)
- [What a plugin can do](#what-a-plugin-can-do)
- [Finding mistakes](#finding-mistakes)
- [Limits](#limits)
- [Sharing your plugin](#sharing-your-plugin)
- [Coming from Obsidian](#coming-from-obsidian)

## Your first plugin

1. In Amethyst, turn on *Settings → Plugins → Use plugins*. Click **Open** beside *Plugins folder*.
2. Make a folder there named `hello`, with two files in it.

   `manifest.json`:

   ```json
   {
     "id": "hello",
     "name": "Hello",
     "version": "1.0.0",
     "description": "Says what is playing.",
     "author": "Your name"
   }
   ```

   `main.js`:

   ```js
   const { Plugin, Notice } = require('amethyst');

   module.exports = class Hello extends Plugin {
     onload() {
       this.on('song-change', (song) => {
         if (song) new Notice(`Now playing: ${song.title}`);
       });
     }
   };
   ```

3. Back in Settings, click **Reload** and turn on *Hello*. Play a song.

After each change, click **Reload** again. The folder [listening-journal](listening-journal) holds a complete plugin with a page, a command, a menu entry, options and saved data. Import it to try it out.

## The manifest

| Field | |
| --- | --- |
| `id` | Required. Only `a-z`, `0-9` and hyphens. Never change it: it is how Amethyst knows an update from a new plugin. |
| `name` | Required. Shown in Settings. |
| `version` | Required, such as `1.0.0`. |
| `description` | Required. One or two sentences. |
| `author` | Required. |
| `authorUrl` | An `https://` address. |
| `minAppVersion` | The oldest Amethyst the plugin works with. Older ones do not start it. |

Beside `manifest.json` and `main.js`, the folder can hold `styles.css`, which is loaded by itself, and any other files, such as pictures.

## What a plugin can do

`main.js` exports a class that extends `Plugin`. Amethyst calls `onload()` when the plugin starts and `onunload()` when it stops. Whatever you add with the methods below is taken away by itself, so most plugins need no `onunload()`.

[amethyst.d.ts](amethyst.d.ts) describes everything exactly. Copy it into your project, and editors such as VS Code help while you type.

### Add to the app

```js
// A command: in the list that opens with Ctrl + P, and on a key if you like.
this.addCommand({ id: 'skip', name: 'Skip twice', hotkey: 'Ctrl+Shift+K', run: () => this.skipTwice() });

// A page in the sidebar. What you return is called when the page is left.
this.addPage({
  id: 'stats',
  name: 'Statistics',
  render: (element) => {
    element.append(`${this.app.library.songs.length} songs`);
    return () => {};
  },
});
this.openPage('stats');

// An entry in the menu that opens with a right-click on songs.
this.addSongMenuItem({ name: 'Count Plays', run: (songs) => this.count(songs) });
```

A hotkey needs Ctrl or Alt, unless it is an F key. Amethyst's own shortcuts always win.

### Use the music

```js
const { player, library, playlists } = this.app;

player.song; // { title, artist, album, … } or null
player.isPlaying;
player.position; // in seconds, as is player.duration
player.upNext;
await player.toggle(); // also next(), previous(), seek(seconds), setVolume(0.5)
await player.play(library.songs, { shuffle: true });
await player.playNext([song]); // or playLast
player.playCount(song);

const id = await playlists.create('Short songs', library.songs.filter((song) => song.durationMs < 120_000));
await playlists.add(id, [song]);
```

Songs belong to Amethyst. Make a copy with `{ ...song }` before you change one.

### Hear what happens

```js
this.on('song-change', (song) => {}); // null when nothing is playing any more
this.on('play-change', (isPlaying) => {});
this.on('library-change', (songs) => {});
this.registerInterval(() => {}, 1_000); // instead of setInterval
this.registerDomEvent(window, 'focus', () => {}); // instead of addEventListener
this.register(() => {}); // cleans up something of your own
```

### Save data and offer options

```js
this.data = { isLoud: false, ...(await this.loadData()) };

this.addSettings((element) => {
  new Setting(element)
    .setName('Loud')
    .setDescription('Shows a message for every song.')
    .addToggle({
      value: this.data.isLoud,
      onChange: async (isLoud) => {
        this.data.isLoud = isLoud;
        await this.saveData(this.data);
      },
    });
});
```

There are also `addText`, `addDropdown` and `addButton`. The options open with the *Options* button in Settings. Data is kept in `data.json` in the plugin's folder, and stays there when the plugin is updated.

### Look like the app

Ordinary buttons, fields, lists and headings in your page look right without any styles. In `styles.css`, use the colours of the app:

```css
.my-plugin-note {
  color: var(--dim); /* also --ink, --faint, --accent, --accent-ink, --good, --warn, --danger */
  border: 1px solid var(--line);
}
```

Start the names of your classes with the ID of your plugin. For a picture in your folder, use `this.fileUrl('images/note.svg')`.

## Finding mistakes

- An error is shown as a message, and in Settings if the plugin could not start.
- **Ctrl + Shift + I** opens the developer tools. The *Console* has every error with its line, and what you write with `console.log`.
- A plugin that hangs Amethyst while it starts is switched off at the next start.
- `Amethyst.exe --safe-mode` starts without any plugins. Close Amethyst first.

## Limits

- `require` only knows `amethyst`. To use other packages, bundle them into `main.js`, for example with esbuild:

  ```powershell
  npx esbuild src/main.ts --bundle --external:amethyst --format=cjs --outfile=main.js
  ```

  This also lets you write TypeScript and `import { Plugin } from 'amethyst'`.
- Plugins run in the page of the app. They cannot read files, start programs or use Node.js.
- Plugins cannot reach other websites. `fetch` only gets files of your plugin and the few sites Amethyst uses itself. `this.app.openLink(url)` opens a page in the browser.
- `eval` does not work.
- The playlists you can use are the ones kept on this PC, not those in Apple Music.
- Anything not described here, such as `window.amethyst` or the elements of the app, can change at any time. Please keep away from haptic devices: people rely on Amethyst's own limits and stop button for them.

**Titles and names come from files and the web.** Add them with `append` or `textContent`, never with `innerHTML`.

## Sharing your plugin

Put `manifest.json`, `main.js` and, if you have them, `styles.css` and pictures into a zip file. They can be in one folder inside it, so the zip that GitHub makes of a repository works too if the finished `main.js` is in it. Amethyst leaves out `data.json`, `node_modules` and names that start with a dot. A plugin can have up to 50 MB and 2,000 files.

People import the zip under *Settings → Plugins*. To send out an update, raise the `version` and share a new zip. Importing it replaces the plugin and keeps its data.

Tell people what your plugin does with their data. They have no other way to know.

## Coming from Obsidian

| Obsidian | Amethyst |
| --- | --- |
| `require('obsidian')` | `require('amethyst')` |
| `addCommand({ callback, hotkeys })` | `addCommand({ run, hotkey: 'Ctrl+Shift+L' })` |
| `registerView`, `addRibbonIcon` | `addPage` |
| `addSettingTab(new PluginSettingTab(…))` | `addSettings((element) => …)` |
| `new Setting(el).setDesc(…)` | `new Setting(el).setDescription(…)` |
| `.addToggle((toggle) => toggle.setValue(…).onChange(…))` | `.addToggle({ value, onChange })` |
| `registerEvent(app.workspace.on(…))` | `on('song-change', …)` |
| `loadData`, `saveData`, `registerInterval`, `registerDomEvent`, `register`, `Notice` | the same |

Plugins made for Obsidian do not run in Amethyst as they are.
