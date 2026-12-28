import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('exchange', {
  loadMarket: (league: string, force = false) => ipcRenderer.invoke('market:load', league, force),
  listLeagues: () => ipcRenderer.invoke('leagues:list'),
  listFilters: () => ipcRenderer.invoke('filter:list'),
  pickFilter: () => ipcRenderer.invoke('filter:pick'),
  readFilter: (path: string) => ipcRenderer.invoke('filter:read', path),
  filterModified: (path: string) => ipcRenderer.invoke('filter:modified', path),
  saveFilter: (source: string, text: string) => ipcRenderer.invoke('filter:save', source, text),
  listSounds: () => ipcRenderer.invoke('sound:list'),
  readSound: (file: string) => ipcRenderer.invoke('sound:read', file),
  openSoundFolder: () => ipcRenderer.invoke('sound:folder'),
  watchClipboard: (on: boolean) => ipcRenderer.invoke('clipboard:watch', on),
  onClipboard: (cb: (text: string) => void) => {
    const fn = (_e: unknown, text: string) => cb(String(text));
    ipcRenderer.on('clipboard:text', fn);
    return () => { ipcRenderer.removeListener('clipboard:text', fn); };
  },
  pinWindow: (on: boolean) => ipcRenderer.invoke('window:pin', on),
  // In-game overlay. The main window sends state and hears actions; the overlay window does the reverse.
  showOverlay: (state: unknown) => ipcRenderer.invoke('overlay:show', state),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  getOverlayState: () => ipcRenderer.invoke('overlay:get'),
  overlayMouse: (interactive: boolean) => ipcRenderer.invoke('overlay:mouse', interactive),
  overlayAction: (action: unknown) => ipcRenderer.invoke('overlay:action', action),
  onOverlayState: (cb: (state: unknown) => void) => {
    const fn = (_e: unknown, state: unknown) => cb(state);
    ipcRenderer.on('overlay:state', fn);
    return () => { ipcRenderer.removeListener('overlay:state', fn); };
  },
  onOverlayAction: (cb: (action: unknown) => void) => {
    const fn = (_e: unknown, action: unknown) => cb(action);
    ipcRenderer.on('overlay:action', fn);
    return () => { ipcRenderer.removeListener('overlay:action', fn); };
  },
});
