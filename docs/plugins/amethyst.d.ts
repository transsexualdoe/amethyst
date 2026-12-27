/**
 * Everything a plugin gets from `require('amethyst')`.
 *
 * Copy this file into your project for help while typing. Amethyst's own code
 * is checked against it, so it always matches the version it came with.
 */
declare module 'amethyst' {
  /** A song. Never change one, make a copy instead. */
  export interface Song {
    /** Apple's ID, or `file:…` for a file on this PC. */
    readonly id: string;
    readonly source: 'catalog' | 'library' | 'file';
    readonly title: string;
    readonly artist: string;
    readonly album: string;
    readonly albumArtist?: string;
    readonly genre?: string;
    /** 0 for live radio. */
    readonly durationMs: number;
    readonly trackNumber?: number;
    readonly discNumber?: number;
    readonly releaseDate?: string;
    readonly dateAdded?: string;
    /** Its cover. Apple's addresses hold `{w}` and `{h}`, to be replaced with a size in pixels. */
    readonly artwork?: { readonly url: string };
    /** Public link to Apple Music. */
    readonly url?: string;
  }

  export interface Player {
    /** What is playing or paused right now. */
    readonly song: Song | null;
    readonly isPlaying: boolean;
    /** Seconds into the song. */
    readonly position: number;
    /** Length of the song in seconds, 0 for live radio. */
    readonly duration: number;
    /** From 0 to 1. */
    readonly volume: number;
    /** The songs coming up after this one. */
    readonly upNext: readonly Song[];
    play(songs: readonly Song[], options?: { startIndex?: number; shuffle?: boolean }): Promise<void>;
    /** Plays or pauses. */
    toggle(): Promise<void>;
    next(): Promise<void>;
    previous(): Promise<void>;
    seek(seconds: number): Promise<void>;
    setVolume(volume: number): void;
    /** Adds songs right after the current one. */
    playNext(songs: readonly Song[]): Promise<void>;
    /** Adds songs at the end of Up Next. */
    playLast(songs: readonly Song[]): Promise<void>;
    /** How often Amethyst counted the song as played. */
    playCount(song: Song): number;
  }

  export interface Library {
    /** All songs, from files on this PC and from Apple Music. */
    readonly songs: readonly Song[];
  }

  export interface Playlist {
    readonly id: string;
    readonly name: string;
    readonly songs: readonly Song[];
  }

  /** The playlists kept on this PC. */
  export interface Playlists {
    readonly all: readonly Playlist[];
    /** Answers with the ID of the new playlist. */
    create(name: string, songs?: readonly Song[]): Promise<string>;
    add(id: string, songs: readonly Song[]): Promise<void>;
  }

  export interface Events {
    /** Another song started, or nothing is playing any more. */
    'song-change': Song | null;
    /** The music started or stopped. */
    'play-change': boolean;
    /** Songs were added, removed or changed. */
    'library-change': readonly Song[];
  }

  export interface App {
    /** The version of Amethyst, such as `1.0.0`. */
    readonly version: string;
    readonly player: Player;
    readonly library: Library;
    readonly playlists: Playlists;
    /** Opens a web page in the browser. */
    openLink(url: string): void;
  }

  export interface Manifest {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly description: string;
    readonly author: string;
  }

  /**
   * Fills an empty element. It is called each time the element is shown. The
   * function it may return is called when the element goes away.
   */
  export type Render = (element: HTMLElement) => void | (() => void);

  export interface Command {
    /** Unique within the plugin. */
    id: string;
    name: string;
    /** Such as `Ctrl+Shift+L`. It needs Ctrl or Alt, unless it is an F key. Amethyst's own shortcuts win. */
    hotkey?: string;
    run: () => unknown;
  }

  export interface Page {
    /** Unique within the plugin. */
    id: string;
    /** Shown in the sidebar and as the heading. */
    name: string;
    render: Render;
  }

  export interface MenuEntry {
    name: string;
    /** Gets the selected songs. */
    run: (songs: readonly Song[]) => unknown;
  }

  /**
   * Export a class that extends this one. Whatever is added with the methods
   * here is taken away by itself when the plugin is switched off.
   */
  export class Plugin {
    constructor(app: App, manifest: Manifest);
    readonly app: App;
    readonly manifest: Manifest;

    /** Called when the plugin is switched on, and at each start of Amethyst. */
    onload(): unknown;
    /** Called when the plugin is switched off. */
    onunload(): unknown;

    /** Adds a command to the list that opens with Ctrl + P. */
    addCommand(command: Command): void;
    /** Adds a page to the sidebar. */
    addPage(page: Page): void;
    /** Goes to a page of this plugin. */
    openPage(id: string): void;
    /** Adds an entry to the menu that opens with a right-click on songs. */
    addSongMenuItem(entry: MenuEntry): void;
    /** Adds the *Options* button in Settings. */
    addSettings(render: Render): void;

    on<Name extends keyof Events>(event: Name, listener: (value: Events[Name]) => unknown): void;
    /** Like `addEventListener`. */
    registerDomEvent(target: EventTarget, type: string, listener: (event: Event) => unknown): void;
    /** Like `setInterval`. */
    registerInterval(run: () => unknown, milliseconds: number): void;
    /** Has something of your own cleaned up when the plugin is switched off. */
    register(cleanUp: () => unknown): void;

    /** The address of a file in the plugin's folder, for pictures and the like. */
    fileUrl(path: string): string;
    /** What was saved last, or `null`. It is kept in `data.json` in the plugin's folder. */
    loadData(): Promise<any>;
    /** Saves anything that fits into JSON. */
    saveData(data: unknown): Promise<void>;
  }

  /** Shows a short message. */
  export class Notice {
    readonly text: string;
    constructor(text: string);
  }

  /** A row with a name, a description and controls, for settings and pages. */
  export class Setting {
    constructor(parent: HTMLElement);
    setName(name: string): this;
    setDescription(text: string): this;
    addToggle(options: { value: boolean; onChange: (value: boolean) => unknown }): this;
    addText(options: { value: string; placeholder?: string; onChange: (value: string) => unknown }): this;
    addDropdown(options: { value: string; choices: Record<string, string>; onChange: (value: string) => unknown }): this;
    addButton(options: { text: string; onClick: () => unknown }): this;
  }
}
