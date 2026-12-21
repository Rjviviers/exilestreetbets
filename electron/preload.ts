import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('exchange', {
  loadMarket: (league: string, force = false) => ipcRenderer.invoke('market:load', league, force),
  listLeagues: () => ipcRenderer.invoke('leagues:list'),
  watchClipboard: (on: boolean) => ipcRenderer.invoke('clipboard:watch', on),
  onClipboard: (cb: (text: string) => void) => {
    const fn = (_e: unknown, text: string) => cb(String(text));
    ipcRenderer.on('clipboard:text', fn);
    return () => { ipcRenderer.removeListener('clipboard:text', fn); };
  },
  pinWindow: (on: boolean) => ipcRenderer.invoke('window:pin', on),
});
