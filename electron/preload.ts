import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('exchange', {
  loadMarket: (league: string, force = false) => ipcRenderer.invoke('market:load', league, force),
  listLeagues: () => ipcRenderer.invoke('leagues:list'),
});
