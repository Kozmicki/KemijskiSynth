const { contextBridge, ipcRenderer } = require("electron");

// Tanka prekmostnica izlaže samo dozvoljene IPC pozive izoliranom React rendereru.
contextBridge.exposeInMainWorld("kemijski", {
  listSpectra: () => ipcRenderer.invoke("spectra:list"),
  analyzeSpectrum: id => ipcRenderer.invoke("spectra:analyze", id),
  importSpectrum: () => ipcRenderer.invoke("spectra:import"),
  saveProject: project => ipcRenderer.invoke("project:save", project),
  openProject: () => ipcRenderer.invoke("project:open"),
  savePatchPattern: cables => ipcRenderer.invoke("patch:save", cables),
  openPatchPattern: () => ipcRenderer.invoke("patch:open"),
  saveDrumPattern: pattern => ipcRenderer.invoke("drums:save", pattern),
  openDrumPattern: () => ipcRenderer.invoke("drums:open"),
  exportWav: bytes => ipcRenderer.invoke("audio:export", bytes),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  savePreferences: preferences => ipcRenderer.invoke("settings:preferences", preferences),
  selectPython: () => ipcRenderer.invoke("settings:python"),
  resetPython: () => ipcRenderer.invoke("settings:default-python"),
  isFullscreen: () => ipcRenderer.invoke("window:fullscreen:get"),
  toggleFullscreen: () => ipcRenderer.invoke("window:fullscreen:toggle"),
  onMenuCommand: callback => {
    const listener = (_event, command) => callback(command);
    ipcRenderer.on("menu:command", listener);
    return () => ipcRenderer.removeListener("menu:command", listener);
  },
  onFullscreenChange: callback => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on("window:fullscreen:changed", listener);
    return () => ipcRenderer.removeListener("window:fullscreen:changed", listener);
  },
});
