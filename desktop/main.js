import { app, BrowserWindow, dialog, ipcMain, Menu, session } from "electron";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { validatePatchPattern } from "../src/audio/patchbay.js";
import { validateDrumPattern } from "../src/audio/drumPatterns.js";
import { navigationItems } from "../src/navigation.js";

// Glavni proces je jedina granica prema datotečnom sustavu i Pythonu; renderer pristupa njima samo preko IPC API-ja.
const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "..");
const dataRoot = () => app.isPackaged ? path.join(process.resourcesPath, "appdata") : projectRoot;
const spectraRoot = () => path.join(dataRoot(), "spectra");
const importsRoot = () => path.join(app.getPath("userData"), "spectra");
const settingsPath = () => path.join(app.getPath("userData"), "settings.json");
const maxSpectrumBytes = 20 * 1024 * 1024;
let window;

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw new Error(`Could not read ${path.basename(file)}: ${error.message}`);
  }
}

async function pythonExecutable() {
  const settings = await readJson(settingsPath(), {});
  if (settings.pythonPath) return settings.pythonPath;
  const bundled = path.join(process.resourcesPath, "python-runtime",
    process.platform === "win32" ? "python.exe" : "bin/python3");
  if (app.isPackaged) {
    try {
      await fs.access(bundled);
      return bundled;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return process.platform === "win32" ? "python" : "python3";
}

async function analyze(file) {
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > maxSpectrumBytes) {
    throw new Error("Spectrum must be a file smaller than 20 MB.");
  }
  const executable = await pythonExecutable();
  const script = path.join(dataRoot(), "python", "chemistry_analysis.py");
  try {
    const { stdout } = await execFileAsync(executable, [script, file], {
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });
    return JSON.parse(stdout);
  } catch (error) {
    let detail = error.message;
    if (error.stderr) {
      try {
        detail = JSON.parse(error.stderr).error || error.stderr;
      } catch {
        detail = error.stderr;
      }
    } else if (error.code === "ENOENT") {
      detail = "Python 3 was not found. Select Python in Settings.";
    }
    throw new Error(`Spectrum analysis failed: ${detail}`);
  }
}

async function listSpectra() {
  const manifest = await readJson(path.join(spectraRoot(), "manifest.json"), []);
  const entries = await fs.readdir(spectraRoot(), { withFileTypes: true });
  const files = entries.filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith(".jdx"));
  const builtIn = files.map(entry => {
    const item = manifest.find(record => record.file_name === entry.name);
    return {
      id: `nist:${entry.name}`,
      name: item?.name || path.parse(entry.name).name,
      formula: item?.formula || "",
      source: item?.source || "Local JCAMP file",
      url: item?.record_url || "",
    };
  });
  let custom = [];
  try {
    const names = await fs.readdir(importsRoot());
    for (const name of names.filter(name => /^[a-f0-9]{64}\.json$/.test(name))) {
      const item = await readJson(path.join(importsRoot(), name), null);
      const id = name.slice(0, -5);
      if (item && await fs.stat(path.join(importsRoot(), `${id}.jdx`)).catch(error => {
        if (error.code === "ENOENT") return null;
        throw error;
      })) {
        custom.push({ id: `custom:${id}`, name: item.name, formula: item.formula,
          source: "Custom file", url: "" });
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return [...builtIn, ...custom].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

function spectrumPath(id) {
  if (typeof id !== "string") throw new Error("Invalid spectrum identifier.");
  if (/^nist:[^/\\:]+\.jdx$/i.test(id)) return path.join(spectraRoot(), id.slice(5));
  if (/^custom:[a-f0-9]{64}$/.test(id)) return path.join(importsRoot(), `${id.slice(7)}.jdx`);
  throw new Error("Invalid spectrum identifier.");
}

function register(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error("Untrusted request source.");
    }
    return handler(...args);
  });
}

function registerHandlers() {
  register("window:fullscreen:get", () => window.isFullScreen());
  register("window:fullscreen:toggle", () => {
    window.setFullScreen(!window.isFullScreen());
    return window.isFullScreen();
  });
  register("spectra:list", listSpectra);
  register("spectra:analyze", async id => {
    const item = (await listSpectra()).find(entry => entry.id === id);
    if (!item) throw new Error("Spectrum not found in library.");
    return { ...await analyze(spectrumPath(id)), library: item };
  });
  register("spectra:import", async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: "Select a JCAMP-DX spectrum", properties: ["openFile"],
      filters: [{ name: "JCAMP-DX", extensions: ["jdx", "dx"] }],
    });
    if (selected.canceled) return null;
    const file = selected.filePaths[0];
    if (![".jdx", ".dx"].includes(path.extname(file).toLowerCase())) {
      throw new Error("Select a .jdx or .dx file.");
    }
    const parsed = await analyze(file);
    const bytes = await fs.readFile(file);
    const hash = createHash("sha256").update(bytes).digest("hex");
    await fs.mkdir(importsRoot(), { recursive: true });
    await fs.writeFile(path.join(importsRoot(), `${hash}.jdx`), bytes);
    await fs.writeFile(path.join(importsRoot(), `${hash}.json`), JSON.stringify({
      name: parsed.title || path.basename(file), formula: parsed.formula || "",
    }, null, 2));
    return `custom:${hash}`;
  });
  register("project:save", async project => {
    const serialized = JSON.stringify(project, null, 2);
    if (!serialized || Buffer.byteLength(serialized) > 1024 * 1024) throw new Error("Project is too large.");
    const selected = await dialog.showSaveDialog(window, {
      title: "Save project", defaultPath: "chem-music-studio-live.json",
      filters: [{ name: "Chem Music Studio live project", extensions: ["json"] }],
    });
    if (selected.canceled || !selected.filePath) return false;
    await fs.writeFile(selected.filePath, serialized, "utf8");
    return true;
  });
  register("project:open", async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: "Open project", properties: ["openFile"],
      filters: [{ name: "Chem Music Studio live project", extensions: ["json"] }],
    });
    if (selected.canceled) return null;
    const stat = await fs.stat(selected.filePaths[0]);
    if (stat.size > 1024 * 1024) throw new Error("Project is too large.");
    return JSON.parse(await fs.readFile(selected.filePaths[0], "utf8"));
  });
  register("patch:save", async cables => {
    const pattern = validatePatchPattern({ format: "chem-music-studio-patch", version: 1, cables });
    const selected = await dialog.showSaveDialog(window, {
      title: "Save cable pattern", defaultPath: "patch-cables.json",
      filters: [{ name: "Patch cable pattern", extensions: ["json"] }],
    });
    if (selected.canceled || !selected.filePath) return false;
    await fs.writeFile(selected.filePath, JSON.stringify(pattern, null, 2), "utf8");
    return true;
  });
  register("patch:open", async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: "Load cable pattern", properties: ["openFile"],
      filters: [{ name: "Patch cable pattern", extensions: ["json"] }],
    });
    if (selected.canceled || !selected.filePaths[0]) return null;
    const stat = await fs.stat(selected.filePaths[0]);
    if (!stat.isFile() || stat.size > 64 * 1024) throw new Error("Patch pattern must be a file smaller than 64 KB.");
    return validatePatchPattern(JSON.parse(await fs.readFile(selected.filePaths[0], "utf8")));
  });
  register("drums:save", async pattern => {
    pattern = validateDrumPattern(pattern);
    const selected = await dialog.showSaveDialog(window, {
      title: "Save drum pattern", defaultPath: "drum-pattern.json",
      filters: [{ name: "Drum pattern", extensions: ["json"] }],
    });
    if (selected.canceled || !selected.filePath) return false;
    await fs.writeFile(selected.filePath, JSON.stringify(pattern, null, 2), "utf8");
    return true;
  });
  register("drums:open", async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: "Load drum pattern", properties: ["openFile"],
      filters: [{ name: "Drum pattern", extensions: ["json"] }],
    });
    if (selected.canceled || !selected.filePaths[0]) return null;
    const stat = await fs.stat(selected.filePaths[0]);
    if (!stat.isFile() || stat.size > 64 * 1024) throw new Error("Drum pattern must be a file smaller than 64 KB.");
    return validateDrumPattern(JSON.parse(await fs.readFile(selected.filePaths[0], "utf8")));
  });
  register("audio:export", async bytes => {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 44 || bytes.byteLength > 100 * 1024 * 1024 ||
        Buffer.from(bytes.subarray(0, 4)).toString("ascii") !== "RIFF" ||
        Buffer.from(bytes.subarray(8, 12)).toString("ascii") !== "WAVE") {
      throw new Error("Invalid WAV data.");
    }
    const selected = await dialog.showSaveDialog(window, {
      title: "Export audio", defaultPath: "chem-music-studio-live.wav",
      filters: [{ name: "WAV audio", extensions: ["wav"] }],
    });
    if (selected.canceled || !selected.filePath) return false;
    await fs.writeFile(selected.filePath, bytes);
    return true;
  });
  register("settings:get", async () => {
    const settings = await readJson(settingsPath(), {});
    return { pythonPath: settings.pythonPath || "", masterStep: settings.masterStep ?? 0.05,
      newProjectMode: settings.newProjectMode ?? "modular" };
  });
  register("settings:preferences", async preferences => {
    if (!preferences || ![0.01, 0.05, 0.1].includes(preferences.masterStep) ||
        !["current", "spectrum", "melody", "sequencer", "modular"].includes(preferences.newProjectMode) ||
        Object.keys(preferences).some(key => !["masterStep", "newProjectMode"].includes(key))) {
      throw new Error("Invalid application preferences.");
    }
    const settings = await readJson(settingsPath(), {});
    await fs.writeFile(settingsPath(), JSON.stringify({ ...settings, ...preferences }, null, 2), "utf8");
    return preferences;
  });
  register("settings:python", async () => {
    const selected = await dialog.showOpenDialog(window, {
      title: "Select a Python 3 executable", properties: ["openFile"],
    });
    if (selected.canceled) return null;
    const executable = selected.filePaths[0];
    let version;
    try {
      version = await execFileAsync(executable, ["--version"], { timeout: 5000, windowsHide: true });
    } catch (error) {
      throw new Error(`Could not start the selected Python: ${error.message}`);
    }
    if (!/^Python 3\./.test(version.stdout.trim())) throw new Error("Select Python version 3.");
    const settings = await readJson(settingsPath(), {});
    await fs.writeFile(settingsPath(), JSON.stringify({ ...settings, pythonPath: executable }, null, 2), "utf8");
    return executable;
  });
  register("settings:default-python", async () => {
    const settings = await readJson(settingsPath(), {});
    await fs.writeFile(settingsPath(), JSON.stringify({ ...settings, pythonPath: "" }, null, 2), "utf8");
    return "";
  });
}

app.whenReady().then(() => {
  const command = name => () => window?.webContents.send("menu:command", name);
  const menu = Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ role: "appMenu", label: "Chem Music Studio live" }] : []),
    { label: "File", submenu: [
      { label: "New project", accelerator: "CommandOrControl+N", click: command("n") },
      { label: "Open project", accelerator: "CommandOrControl+O", click: command("o") },
      { label: "Save project", accelerator: "CommandOrControl+S", click: command("s") },
      { label: "Export WAV", accelerator: "CommandOrControl+E", click: command("e") },
      { type: "separator" },
      ...navigationItems.map(([id, , label]) => ({ label, click: command(`page:${id}`) })),
      { type: "separator" }, { role: "close" },
    ] },
    { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" },
  ]);
  Menu.setApplicationMenu(menu);
  if (process.platform === "darwin") {
    const appMenu = menu?.items.find(item => item.role?.toLowerCase() === "appmenu");
    if (appMenu) {
      appMenu.label = "Chem Music Studio live";
      for (const item of appMenu.submenu?.items || []) {
        if (typeof item.label === "string") item.label = item.label.replaceAll(app.getName(), "Chem Music Studio live");
      }
      Menu.setApplicationMenu(menu);
    }
    app.setAboutPanelOptions({ applicationName: "Chem Music Studio live" });
  }
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  registerHandlers();
  const createWindow = () => {
    window = new BrowserWindow({
      width: 1440, height: 920, minWidth: 850, minHeight: 650,
      title: "Chem Music Studio live", backgroundColor: "#0d1018",
      webPreferences: {
        preload: path.join(here, "preload.js"), contextIsolation: true,
        nodeIntegration: false, sandbox: true,
      },
    });
    const reportFullscreen = () => window.webContents.send("window:fullscreen:changed", window.isFullScreen());
    window.on("enter-full-screen", reportFullscreen);
    window.on("leave-full-screen", reportFullscreen);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", event => event.preventDefault());
    if (process.env.NODE_ENV === "development") window.loadURL("http://127.0.0.1:5173");
    else window.loadFile(path.join(projectRoot, "dist", "index.html"));
    window.on("closed", () => { window = null; });
  };
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
