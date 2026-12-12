import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Header from "./components/Header.js";
import Sidebar from "./components/Sidebar.js";
import PeriodicTable from "./components/PeriodicTable.js";
import MoleculeEditor from "./components/MoleculeEditor.js";
import MoleculeInfo from "./components/MoleculeInfo.js";
import SpectrumViewer from "./components/SpectrumViewer.js";
import Synthesizer from "./components/Synthesizer.js";
import { CvControls } from "./components/CvControls.js";
import AudioControls from "./components/AudioControls.js";
import Settings from "./components/Settings.js";
import Library from "./components/Library.js";
import { parseMoleculeFormulas, formatFormula } from "./chemistry/formulas.js";
import { validateProject } from "./chemistry/projects.js";
import { AudioEngine, initialAudioSettings } from "./audio/audioEngine.js";
import { defaultPatchCables } from "./audio/patchbay.js";
import { randomizeKnobs } from "./audio/randomizeKnobs.js";
import { navigationItems } from "./navigation.js";

const titles = Object.fromEntries(navigationItems.map(([id, , title]) => [id, title]));
const api = window.kemijski;
const defaultPatchSource = "both";

// Modul orkestrira stanje projekta i prijelaze između React sučelja i Web Audio enginea.
export default function App() {
  const [page, setPage] = useState("studio");
  const [formula, setFormula] = useState("H2O");
  const [moleculeName, setMoleculeName] = useState("Water");
  const [selectedElement, setSelectedElement] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [spectrumId, setSpectrumId] = useState(null);
  const [spectrum, setSpectrum] = useState(null);
  const [audio, setAudio] = useState(() => {
    const initial = structuredClone(initialAudioSettings);
    initial.mode = "modular";
    initial.patchbay.source = defaultPatchSource;
    initial.patchbay.cables = defaultPatchCables(initial.patchbay.source);
    return randomizeKnobs(initial);
  });
  const [playback, setPlayback] = useState("stopped");
  const [bassPlaying, setBassPlaying] = useState(false);
  const [drumsPlaying, setDrumsPlaying] = useState(false);
  const [currentDrumStep, setCurrentDrumStep] = useState(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [currentNote, setCurrentNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadingSpectrum, setLoadingSpectrum] = useState(false);
  const [pythonPath, setPythonPath] = useState("");
  const [preferences, setPreferences] = useState({ masterStep: 0.05, newProjectMode: "modular" });
  const [status, setStatus] = useState("Select a molecule or elements and start playback.");
  const [error, setError] = useState("");
  const engine = useRef(null);
  if (!engine.current) engine.current = new AudioEngine();
  const getCvValues = useCallback(() => engine.current.cvValues(), []);
  const playToken = useRef(0);
  const spectrumToken = useRef(0);
  const shortcuts = useRef({});
  const parsed = useMemo(() => {
    // Parsiranje se memoizira po formuli; molekule ostaju odvojene za melodiju, a brojevi atoma zbrajaju se za slojeve.
    try {
      const molecules = formula.trim() ? parseMoleculeFormulas(formula) : [];
      const counts = molecules.reduce((combined, molecule) => {
        for (const [symbol, count] of Object.entries(molecule)) {
          combined[symbol] = (combined[symbol] || 0) + count;
        }
        return combined;
      }, {});
      return { molecules, counts, error: "" };
    } catch (exception) { return { molecules: [], counts: {}, error: exception.message }; }
  }, [formula]);

  shortcuts.current = {
    s: saveProject, o: openProject, n: newProject, f: toggleFullscreen, e: exportAudio,
    toggle: togglePlayback,
    volume: delta => {
      if (audio.mode === "modular" && audio.patchbay.cables.some(cable => cable.to === "output.level")) {
        report("Master volume is controlled by CV.");
        return;
      }
      changeAudio({ ...audio, master: Math.max(0, Math.min(1,
        Math.round((audio.master + delta * preferences.masterStep) * 100) / 100)) });
    },
    navigate: delta => setPage(current => {
      const index = navigationItems.findIndex(([id]) => id === current);
      return navigationItems[(index + delta + navigationItems.length) % navigationItems.length][0];
    }),
    menu: command => {
      if (command.startsWith("page:") && titles[command.slice(5)]) setPage(command.slice(5));
      else if (shortcuts.current[command]) shortcuts.current[command]();
    },
  };

  function report(message) { setError(""); setStatus(message); }
  function fail(exception) { setStatus(""); setError(exception.message || String(exception)); }
  function stopAll(state = "stopped") {
    playToken.current++;
    engine.current.stop();
    setPlayback(state);
    setBassPlaying(false);
    setDrumsPlaying(false);
    setCurrentDrumStep(null);
    setCurrentNote(null);
  }

  function changeAudio(next) {
    // Strukturne promjene koje utječu na Web Audio graf najprije prekidaju playback radi sinkronizacije.
    const patchChanged = JSON.stringify(next.patchbay.cables) !== JSON.stringify(audio.patchbay.cables);
    const patchSourceChanged = next.patchbay.source !== audio.patchbay.source;
    if (next.mode !== audio.mode || next.synth.lfo.target !== audio.synth.lfo.target ||
        next.synth.lfo.enabled !== audio.synth.lfo.enabled ||
        (next.mode === "modular" && ((next.waveform !== audio.waveform &&
          next.patchbay.cables.some(cable => cable.to === "vco.pulseWidth")) ||
          (next.modules.vco2.waveform !== audio.modules.vco2.waveform &&
          next.patchbay.cables.some(cable => cable.to === "vco2.pulseWidth")))) ||
        (["sequencer", "modular"].includes(next.mode) && next.sequencer.length !== audio.sequencer.length) ||
        (next.mode === "modular" && (patchChanged || patchSourceChanged))) stopAll();
    const source = engine.current.graph?.sequence?.layer;
    const modularSource = engine.current.graph?.modular;
    const solo = Object.values(next.layers).some(layer => layer.enabled && layer.solo);
    if (next.bpm === 0 || next.muted || (source && !modularSource &&
        (!next.layers[source].enabled || (solo && !next.layers[source].solo)))) setCurrentNote(null);
    if (next.bpm === 0) setCurrentDrumStep(null);
    setAudio(next);
  }

  useEffect(() => {
    if (!api) { fail(new Error("The interface is only available in the Electron application.")); return; }
    api.listSpectra().then(setCatalog).catch(fail);
    api.getSettings().then(result => {
      setPythonPath(result.pythonPath);
      setPreferences({ masterStep: result.masterStep, newProjectMode: result.newProjectMode });
    }).catch(fail);
    api.isFullscreen().then(setFullscreen).catch(fail);
    const unsubscribeFullscreen = api.onFullscreenChange(setFullscreen);
    const unsubscribeMenu = api.onMenuCommand(command => shortcuts.current.menu(command));
    const activeEngine = engine.current;
    return () => { activeEngine.stop(); unsubscribeFullscreen(); unsubscribeMenu(); };
  }, []);

  useEffect(() => {
    const onShortcut = event => {
      if (event.altKey) return;
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.repeat) {
        const command = event.key.toLowerCase();
        if (["s", "o", "n", "f", "e"].includes(command)) {
          event.preventDefault();
          shortcuts.current[command]();
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          shortcuts.current.navigate(event.key === "ArrowUp" ? -1 : 1);
        }
        return;
      }
      if (event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, button, [contenteditable='true'], [role='button']")) return;
      if (event.key === " " && !event.repeat) {
        event.preventDefault();
        shortcuts.current.toggle();
      } else if (["+", "-", "Add", "Subtract"].includes(event.key)) {
        event.preventDefault();
        shortcuts.current.volume(event.key === "+" || event.key === "Add" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    try { engine.current.update(audio); }
    catch (exception) { stopAll(); fail(exception); }
  }, [audio]);

  async function loadSpectrum(id, updateFormula = true) {
    // Token sprječava da odgovor starog zahtjeva zamijeni korisnikov noviji odabir.
    const token = ++spectrumToken.current;
    stopAll();
    setSpectrumId(id);
    setSpectrum(null);
    setLoadingSpectrum(true);
    report("Loading and analyzing the measured JCAMP spectrum...");
    try {
      const result = await api.analyzeSpectrum(id);
      if (token !== spectrumToken.current) return;
      setSpectrum(result);
      if (updateFormula) {
        const nextFormula = result.library.formula || result.formula;
        if (nextFormula) {
          parseMoleculeFormulas(nextFormula);
          setFormula(nextFormula);
        }
        setMoleculeName(result.library.name || "");
      }
      report(`Spectrum loaded: ${result.library.name}.`);
    } catch (exception) {
      if (token === spectrumToken.current) fail(exception);
    } finally {
      if (token === spectrumToken.current) setLoadingSpectrum(false);
    }
  }

  async function importSpectrum() {
    try {
      const id = await api.importSpectrum();
      if (!id) return;
      setCatalog(await api.listSpectra());
      await loadSpectrum(id);
      setPage("spectrum");
    } catch (exception) { fail(exception); }
  }

  function changeFormula(value) {
    stopAll();
    setFormula(value);
  }

  function changeCount(symbol, delta) {
    if (parsed.error) { fail(new Error(parsed.error)); return; }
    const molecules = parsed.molecules.map(counts => ({ ...counts }));
    if (delta > 0) {
      if (!molecules.length) molecules.push({});
      molecules[0][symbol] = (molecules[0][symbol] || 0) + delta;
    } else {
      const index = molecules.findLastIndex(counts => counts[symbol] > 0);
      if (index >= 0) {
        molecules[index][symbol] += delta;
        if (molecules[index][symbol] <= 0) delete molecules[index][symbol];
        if (!Object.keys(molecules[index]).length) molecules.splice(index, 1);
      }
    }
    changeFormula(molecules.map(formatFormula).filter(Boolean).join(", "));
    setError("");
  }

  async function chooseElement(element) {
    if (parsed.error) { fail(new Error(parsed.error)); return; }
    setSelectedElement(element);
    changeCount(element.symbol, 1);
    try { await engine.current.preview(element, audio); }
    catch (exception) { fail(exception); }
  }

  async function play() {
    if (busy || loadingSpectrum) return;
    if (parsed.error) { fail(new Error(parsed.error)); return; }
    const token = ++playToken.current;
    setBusy(true);
    try {
      if (audio.mode === "modular" && engine.current.graph?.modular) {
        engine.current.setMusicEnabled(true);
        engine.current.setBassEnabled(true);
      } else {
        await engine.current.play(parsed.counts, spectrum, audio, setCurrentNote,
          { drumsEnabled: drumsPlaying, onDrumStep: setCurrentDrumStep, molecules: parsed.molecules });
      }
      if (token !== playToken.current) { engine.current.stop(); return; }
      if (audio.mode === "modular" || audio.mode === "sequencer") setBassPlaying(true);
      setPlayback("playing");
      report("Playing active layers.");
    } catch (exception) {
      if (token === playToken.current) fail(exception);
    } finally { setBusy(false); }
  }

  async function exportAudio() {
    if (busy || loadingSpectrum) return;
    if (parsed.error) { fail(new Error(parsed.error)); return; }
    setBusy(true);
    try {
      report("Preparing WAV...");
      const bytes = await engine.current.exportWav(parsed.counts, spectrum, audio, parsed.molecules);
      if (await api.exportWav(bytes)) report("WAV exported.");
      else report("Export canceled.");
    } catch (exception) { fail(exception); }
    finally { setBusy(false); }
  }

  function newProject() {
    spectrumToken.current++;
    stopAll();
    setFormula("H2O");
    setMoleculeName("Water");
    setSpectrumId(null);
    setSpectrum(null);
    setLoadingSpectrum(false);
    const next = structuredClone(initialAudioSettings);
    next.patchbay.source = defaultPatchSource;
    next.patchbay.cables = defaultPatchCables(next.patchbay.source);
    next.mode = preferences.newProjectMode === "current" ? audio.mode : preferences.newProjectMode;
    if (next.mode === "modular") {
      setAudio(randomizeKnobs(next));
    } else {
      setAudio(next);
    }
    setSelectedElement(null);
    report("New project.");
  }

  async function saveProject() {
    try {
      if (parsed.error) throw new Error(parsed.error);
      const project = validateProject({ version: 1, formula, moleculeName, spectrumId, audio });
      report("Saving project...");
      if (await api.saveProject(project)) report("Project saved.");
      else report("Project save canceled.");
    } catch (exception) { fail(exception); }
  }

  async function openProject() {
    try {
      const data = await api.openProject();
      if (!data) return;
      const project = validateProject(data);
      stopAll();
      spectrumToken.current++;
      setFormula(project.formula);
      setMoleculeName(project.moleculeName);
      setAudio(project.audio);
      setSpectrum(null);
      setSpectrumId(project.spectrumId);
      setLoadingSpectrum(false);
      if (project.spectrumId) {
        await loadSpectrum(project.spectrumId, false);
      } else {
        report("Project opened.");
      }
      setPage("studio");
    } catch (exception) { fail(exception); }
  }

  async function toggleFullscreen() {
    try {
      if (!api) throw new Error("Fullscreen is only available in the Electron application.");
      setFullscreen(await api.toggleFullscreen());
    } catch (exception) { fail(exception); }
  }

  function togglePlayback() {
    if (busy || loadingSpectrum) return;
    if (playback === "playing") {
      stopAll();
      report("Audio stopped.");
    }
    else play();
  }

  async function toggleDrums() {
    if (busy || loadingSpectrum || audio.mode !== "modular") return;
    if (drumsPlaying) {
      if (playback === "playing" || bassPlaying) {
        engine.current.setDrumsEnabled(false);
        setDrumsPlaying(false);
        setCurrentDrumStep(null);
      } else stopAll();
      return;
    }
    if (parsed.error) { fail(new Error(parsed.error)); return; }
    const token = ++playToken.current;
    setBusy(true);
    try {
      if (engine.current.graph?.modular) engine.current.setDrumsEnabled(true);
      else await engine.current.play(parsed.counts, spectrum, audio, setCurrentNote,
        { musicEnabled: false, drumsEnabled: true, onDrumStep: setCurrentDrumStep, molecules: parsed.molecules });
      if (token !== playToken.current) { engine.current.stop(); return; }
      setDrumsPlaying(true);
      report("Drums playing.");
    } catch (exception) {
      if (token === playToken.current) fail(exception);
    } finally { setBusy(false); }
  }

  async function toggleBass() {
    if (busy || loadingSpectrum) return;
    if (audio.mode !== "modular") { togglePlayback(); return; }
    if (bassPlaying) {
      if (playback === "playing" || drumsPlaying) {
        engine.current.setBassEnabled(false);
        setBassPlaying(false);
        setCurrentNote(null);
      } else stopAll();
      return;
    }
    if (parsed.error) { fail(new Error(parsed.error)); return; }
    const token = ++playToken.current;
    setBusy(true);
    try {
      if (engine.current.graph?.modular) engine.current.setBassEnabled(true);
      else await engine.current.play(parsed.counts, spectrum, audio, setCurrentNote,
        { musicEnabled: false, bassEnabled: true, drumsEnabled: false, onDrumStep: setCurrentDrumStep,
          molecules: parsed.molecules });
      if (token !== playToken.current) { engine.current.stop(); return; }
      setBassPlaying(true);
      report("Bass playing.");
    } catch (exception) {
      if (token === playToken.current) fail(exception);
    } finally { setBusy(false); }
  }

  async function changePreferences(next) {
    try { setPreferences(await api.savePreferences(next)); report("Application settings saved."); }
    catch (exception) { fail(exception); }
  }

  const editor = <MoleculeEditor formula={formula} moleculeName={moleculeName} counts={parsed.counts} formulaError={parsed.error}
    onFormula={changeFormula} onName={setMoleculeName} onChangeCount={changeCount} onOpenElements={() => setPage("elements")} />;
  const info = <MoleculeInfo spectrum={spectrum} counts={parsed.counts} />;
  const library = <Library items={catalog} selectedId={spectrumId} onImport={importSpectrum}
    onSelect={id => { loadSpectrum(id); setPage("spectrum"); }} busy={loadingSpectrum} />;
  return <CvControls audio={audio} getValues={getCvValues}><div className="app-shell">
    <Sidebar page={page} onSelect={setPage} />
    <main className="workspace">
      <Header title={titles[page]} status={status} error={error} fullscreen={fullscreen}
        onNew={newProject} onOpen={openProject} onSave={saveProject} onToggleFullscreen={toggleFullscreen} />
      <div className="content">
        {page === "studio" && <>
          <div className="studio-intro"><div><p className="eyebrow">SCIENCE MEETS SOUND</p>
            <h2>Molecules you can hear.</h2><p>Build a composition, load a measured IR spectrum and shape its sound.</p></div>
            <button onClick={() => setPage("library")}>Explore spectra ↗</button></div>
          <div className="two-columns">{editor}{info}</div>
          <Synthesizer audio={audio} onAudio={changeAudio} spectrum={spectrum} counts={parsed.counts}
            currentNote={currentNote} getMixerLevels={() => engine.current.mixerLevels()}
            currentDrumStep={currentDrumStep} drumsPlaying={drumsPlaying}
            onToggleDrums={toggleDrums} bassPlaying={bassPlaying} onToggleBass={toggleBass}
            busy={busy || loadingSpectrum} />
          {spectrum && <SpectrumViewer spectrum={spectrum} onLibrary={() => setPage("library")} />}
        </>}
        {page === "elements" && <><PeriodicTable counts={parsed.counts} selected={selectedElement} currentNote={currentNote} onElement={chooseElement} />{editor}</>}
        {page === "molecules" && <><div className="two-columns">{editor}{info}</div>
          <section className="card"><p className="eyebrow">QUICK SELECT</p><h2>Common formulas</h2>
            <div className="button-group">{[["Water", "H2O"], ["Acetone", "C3H6O"], ["Ethanol", "C2H6O"],
              ["Glucose", "C6H12O6"], ["Calcium hydroxide", "Ca(OH)2"]].map(([name, value]) =>
              <button key={value} onClick={() => { changeFormula(value); setMoleculeName(name); report(`Formula: ${name}.`); }}>{name} · {value}</button>)}</div>
            <p className="hint">Changing the formula does not change the selected spectrum; load a matching spectrum from the library.</p>
          </section></>}
        {page === "spectrum" && <><SpectrumViewer spectrum={spectrum} onLibrary={() => setPage("library")} />{info}</>}
        {page === "library" && library}
        {page === "settings" && <Settings pythonPath={pythonPath} audio={audio} onAudio={changeAudio}
          preferences={preferences} onPreferences={changePreferences}
          onChoosePython={async () => { try { const result = await api.selectPython(); if (result !== null) { setPythonPath(result); report("Python selected."); } } catch (exception) { fail(exception); } }}
          onResetPython={async () => { try { setPythonPath(await api.resetPython()); report("Using automatic Python selection."); } catch (exception) { fail(exception); } }} />}
      </div>
    </main>
    <AudioControls state={playback} busy={busy || loadingSpectrum} audio={audio} onAudio={changeAudio} onToggle={togglePlayback}
      getSpectrum={() => engine.current.spectrum()}
      onExport={exportAudio} />
  </div></CvControls>;
}
