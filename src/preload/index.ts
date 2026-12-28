import { CHANNELS, type AmethystBridge, type Unsubscribe } from '@shared/bridge';
import { contextBridge, ipcRenderer } from 'electron';

/** The page never sees `ipcRenderer`, only these functions. */
const bridge: AmethystBridge = {
  bootstrap: () => ipcRenderer.invoke(CHANNELS.bootstrap),
  updateSettings: (patch) => ipcRenderer.invoke(CHANNELS.updateSettings, patch),
  saveDeveloperToken: (token) => ipcRenderer.invoke(CHANNELS.saveDeveloperToken, token),
  publishPlayback: (snapshot) => ipcRenderer.send(CHANNELS.publishPlayback, snapshot),
  publishLyrics: (lyrics) => ipcRenderer.send(CHANNELS.publishLyrics, lyrics),
  reconnectPresence: () => ipcRenderer.invoke(CHANNELS.reconnectPresence),
  onPresenceStatus: (listener) => subscribe(CHANNELS.presenceStatus, listener),
  onPhoneStatus: (listener) => subscribe(CHANNELS.phoneStatus, listener),
  removePhone: (id) => ipcRenderer.invoke(CHANNELS.removePhone, id),
  newPhoneCode: () => ipcRenderer.invoke(CHANNELS.newPhoneCode),
  savePlaylists: (playlists) => ipcRenderer.invoke(CHANNELS.savePlaylists, playlists),
  countPlay: (key) => ipcRenderer.invoke(CHANNELS.countPlay, key),
  countSkip: (key) => ipcRenderer.invoke(CHANNELS.countSkip, key),
  onHeardOnPhone: (listener) => subscribe(CHANNELS.heardOnPhone, listener),
  driveHaptics: (level) => ipcRenderer.send(CHANNELS.driveHaptics, level),
  stopHaptics: () => ipcRenderer.send(CHANNELS.stopHaptics),
  resumeHaptics: () => ipcRenderer.invoke(CHANNELS.resumeHaptics),
  reconnectHaptics: () => ipcRenderer.invoke(CHANNELS.reconnectHaptics),
  scanForDevices: () => ipcRenderer.invoke(CHANNELS.scanForDevices),
  onHapticsStatus: (listener) => subscribe(CHANNELS.hapticsStatus, listener),
  saveTempo: (key, tempo) => ipcRenderer.invoke(CHANNELS.saveTempo, { key, tempo }),
  chooseMusicFolder: () => ipcRenderer.invoke(CHANNELS.chooseMusicFolder),
  addDefaultMusicFolder: () => ipcRenderer.invoke(CHANNELS.addDefaultMusicFolder),
  removeMusicFolder: (path) => ipcRenderer.invoke(CHANNELS.removeMusicFolder, path),
  rescanMusic: () => ipcRenderer.invoke(CHANNELS.rescanMusic),
  lookUpDetails: (id, lookup) => ipcRenderer.invoke(CHANNELS.lookUpDetails, { id, lookup }),
  chooseLibraryFile: () => ipcRenderer.invoke(CHANNELS.chooseLibraryFile),
  forgetLibraryFile: () => ipcRenderer.invoke(CHANNELS.forgetLibraryFile),
  onFilesChanged: (listener) => subscribe(CHANNELS.filesChanged, listener),
  controlWebPlayer: (command) => ipcRenderer.invoke(CHANNELS.controlWebPlayer, command),
  onWebPlayerState: (listener) => subscribe(CHANNELS.webPlayerState, listener),
  allowPlugins: (isAllowed) => ipcRenderer.invoke(CHANNELS.allowPlugins, isAllowed),
  turnPlugin: (id, isOn) => ipcRenderer.invoke(CHANNELS.turnPlugin, { id, isOn }),
  importPlugin: (source) => ipcRenderer.invoke(CHANNELS.importPlugin, source),
  removePlugin: (id) => ipcRenderer.invoke(CHANNELS.removePlugin, id),
  rescanPlugins: () => ipcRenderer.invoke(CHANNELS.rescanPlugins),
  setStartingPlugin: (id) => ipcRenderer.invoke(CHANNELS.setStartingPlugin, id),
  loadPluginData: (id) => ipcRenderer.invoke(CHANNELS.loadPluginData, id),
  savePluginData: (id, json) => ipcRenderer.invoke(CHANNELS.savePluginData, { id, json }),
  openPluginsFolder: () => ipcRenderer.invoke(CHANNELS.openPluginsFolder),
  openDevTools: () => ipcRenderer.invoke(CHANNELS.openDevTools),
  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
  onHistoryCommand: (listener) => subscribe(CHANNELS.historyCommand, listener),
};

contextBridge.exposeInMainWorld('amethyst', bridge);

function subscribe<T>(channel: string, listener: (value: T) => void): Unsubscribe {
  const handler = (_event: Electron.IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}
