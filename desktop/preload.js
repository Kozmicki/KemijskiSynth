const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kemijski", {
  listSpectra: () => ipcRenderer.invoke("spectra:list"),
  analyzeSpectrum: id => ipcRenderer.invoke("spectra:analyze", id),
  importSpectrum: () => ipcRenderer.invoke("spectra:import"),
  saveProject: project => ipcRenderer.invoke("project:save", project),
  openProject: () => ipcRenderer.invoke("project:open"),
  savePatchPattern: cables => ipcRenderer.invoke("patch:save", cables),
  openPatchPattern: () => ipcRenderer.invoke("patch:open"),
  exportWav: bytes => ipcRenderer.invoke("audio:export", bytes),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  selectPython: () => ipcRenderer.invoke("settings:python"),
  resetPython: () => ipcRenderer.invoke("settings:default-python"),
  isFullscreen: () => ipcRenderer.invoke("window:fullscreen:get"),
  toggleFullscreen: () => ipcRenderer.invoke("window:fullscreen:toggle"),
  onFullscreenChange: callback => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on("window:fullscreen:changed", listener);
    return () => ipcRenderer.removeListener("window:fullscreen:changed", listener);
  },
});
