import { useRef, useState } from "react";
import { initialAudioSettings } from "../audio/audioEngine.js";
import { drumPatterns, validateDrumPattern } from "../audio/drumPatterns.js";
import { sequencerPatterns } from "../audio/melody.js";
import Knob from "./Knob.js";
import Mixer from "./Mixer.js";
import Patchbay from "./Patchbay.js";

const sequencerNotes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

function sequencerNoteName(note) {
  const midi = 36 + note;
  return `${sequencerNotes[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

// Synthesizer sastavlja načine reprodukcije i mapira zajedničko audio stanje u module i sekvencere.
export default function Synthesizer({ audio, onAudio, spectrum, counts, currentNote, getMixerLevels,
  currentDrumStep, drumsPlaying, onToggleDrums, bassPlaying, onToggleBass, busy }) {
  const [selectedStep, setSelectedStep] = useState(0);
  const [drumMessage, setDrumMessage] = useState("");
  const [drumError, setDrumError] = useState("");
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const set = (key, value) => onAudio({ ...audio, [key]: value });
  const setFilter = (key, value) => onAudio({ ...audio, filter: { ...audio.filter, [key]: value } });
  const setAcid = (key, value) => onAudio({ ...audio, acid: { ...audio.acid, [key]: value } });
  const setSynth = (key, value) => onAudio({ ...audio, synth: { ...audio.synth, [key]: value } });
  const setVco = (key, value) => onAudio({ ...audio,
    synth: { ...audio.synth, vco: { ...audio.synth.vco, [key]: value } } });
  const setVca = (key, value) => onAudio({ ...audio,
    synth: { ...audio.synth, vca: { ...audio.synth.vca, [key]: value } } });
  const setLfo = (key, value) => onAudio({ ...audio,
    synth: { ...audio.synth, lfo: { ...audio.synth.lfo, [key]: value } } });
  const setModule = (name, key, value) => onAudio({ ...audio,
    modules: { ...audio.modules, [name]: { ...audio.modules[name], [key]: value } } });
  const setFilterEnvelope = (key, value) => onAudio({ ...audio,
    synth: { ...audio.synth, filterEnvelope: { ...audio.synth.filterEnvelope, [key]: value } } });
  const setEq = (key, value) => onAudio({ ...audio, eq: { ...audio.eq, [key]: value } });
  const setStep = (index, key, value) => onAudio({ ...audio,
    sequencer: { ...audio.sequencer, steps: audio.sequencer.steps.map((step, stepIndex) =>
      stepIndex === index ? { ...step, [key]: value } : step) } });
  const toggleDrumStep = (name, index) => onAudio({ ...audio, drums: { ...audio.drums,
    [name]: audio.drums[name].map((enabled, step) => step === index ? !enabled : enabled) } });
  const setDrumLevel = (name, value) => onAudio({ ...audio, drumLevels: { ...audio.drumLevels, [name]: value } });
  const selectedDrumPattern = drumPatterns.find(pattern =>
    Object.keys(pattern.drums).every(name =>
      pattern.drums[name].every((step, index) => step === audio.drums[name][index])) &&
    pattern.accents.every((step, index) => step === audio.drumAccents[index]))?.id || "custom";
  async function saveDrums() {
    try {
      const saved = await window.kemijski.saveDrumPattern({
        format: "chem-music-studio-drums", version: 2, drums: audio.drums,
        accents: audio.drumAccents, accentVolume: audio.drumAccentVolume,
      });
      setDrumError("");
      setDrumMessage(saved ? "Drum pattern saved." : "Drum pattern save canceled.");
    } catch (error) { setDrumMessage(""); setDrumError(error.message); }
  }
  async function loadDrums() {
    try {
      const pattern = await window.kemijski.openDrumPattern();
      if (!pattern) { setDrumError(""); setDrumMessage("Drum pattern load canceled."); return; }
      const validated = validateDrumPattern(pattern);
      onAudio({ ...audioRef.current, drums: validated.drums,
        drumAccents: validated.accents, drumAccentVolume: validated.accentVolume });
      setDrumError("");
      setDrumMessage("Drum pattern loaded.");
    } catch (error) { setDrumMessage(""); setDrumError(error.message); }
  }
  const setFx = (name, key, value) => onAudio({ ...audio,
    fx: { ...audio.fx, [name]: { ...audio.fx[name], [key]: value } } });
  // Acid preset odabire IR vrhove kad postoje, inače atomske glasove, bez mijenjanja općeg načina rada.
  const acidSource = spectrum?.peaks?.length ? "peaks" : "atoms";
  const activeStep = audio.sequencer.steps[selectedStep];
  const selectedPattern = sequencerPatterns.find(pattern =>
    pattern.length === audio.sequencer.length &&
    pattern.steps.every((step, index) => {
      const current = audio.sequencer.steps[index];
      return step.enabled === current.enabled && step.note === current.note &&
        step.accent === current.accent && step.slide === current.slide;
    }))?.id || "custom";
  const selectSequencePattern = id => {
    const pattern = sequencerPatterns.find(item => item.id === id);
    if (!pattern) return;
    setSelectedStep(0);
    onAudio({ ...audio, sequencer: {
      length: pattern.length, steps: structuredClone(pattern.steps),
    } });
  };
  const setBassPreset = mother => {
    setSelectedStep(0);
    const pattern = [0, 0, 7, 0, 3, 0, 7, 10, 0, 0, 7, 0, 3, 0, 7, 5];
    const layers = audio.mode === "modular" ? audio.layers :
      Object.fromEntries(Object.entries(audio.layers).map(([name, layer]) =>
        [name, { ...layer, enabled: name === "atoms" ? true : layer.enabled, solo: name === "atoms" }]));
    onAudio({ ...audio, mode: audio.mode === "modular" ? "modular" : "sequencer", waveform: mother ? "pulse" : "sawtooth",
      attack: 0.01, decay: mother ? 0.25 : 0.15, sustain: mother ? 0.45 : 0.35, release: 0.08,
      layers,
      sequencer: { length: mother ? 32 : 16, steps: Array.from({ length: 32 }, (_, index) => ({
        enabled: mother || index < 16,
        note: pattern[index % pattern.length],
        accent: index % 4 === 0,
        slide: index % 8 === 7,
      })) },
      filter: { enabled: true, type: "lowpass", cutoff: mother ? 1600 : 600,
        q: mother ? 3 : 12, slope: -24 },
      acid: { enabled: !mother, amount: 0.55, decay: 0.18, accent: 0.45, slide: 0.06 },
      synth: { ...audio.synth, pulseWidth: mother ? 0.35 : 0.5, subLevel: 0,
        noiseLevel: mother ? 0.12 : 0, noiseType: "white",
        lfo: { ...audio.synth.lfo, enabled: mother, waveform: "triangle",
          rate: mother ? 0.25 : 0.5, depth: mother ? 0.15 : 0, target: "filter" } },
      eq: { ...audio.eq, low: mother ? 1 : 2, mid: 0, high: -1 } });
  };
  const jacks = (renderJack, ids) => renderJack && <div className="rack-jacks">{ids.map(renderJack)}</div>;
  const sequencerJacks = (renderJack, inputs, outputs) => renderJack && <div className="rack-jacks sequencer-jacks">
    <div>{inputs.map(renderJack)}</div><div>{outputs.map(renderJack)}</div>
  </div>;
  const tempo = <div className="tempo-control">
    <Knob cv="tempo.bpm" label="Melody and effects tempo" value={audio.bpm} defaultValue={initialAudioSettings.bpm}
      min={0} max={300} step={1} unit=" BPM" digits={0} onChange={v => set("bpm", v)} />
  </div>;
  const acidControls = (renderJack, moduleProps, renderHandle) => <div
    className={`acid-controls${renderHandle ? " patch-module patch-module-acid" : ""}`}
    {...(renderHandle ? moduleProps("acid") : {})}>
    {renderHandle && renderHandle("acid", "Acid filter")}
    <div className="card-heading"><label className="toggle-title"><input type="checkbox" checked={audio.acid.enabled}
      aria-label={renderHandle ? "Acid filter envelope" : undefined}
      onChange={e => setAcid("enabled", e.target.checked)} /> {renderHandle ? "Enabled" : "Acid filter envelope"}</label>
      <button onClick={() => onAudio({ ...audio, mode: audio.mode === "modular" ? "modular" : "melody", waveform: "sawtooth",
        attack: 0.01, decay: 0.15, sustain: 0.35, release: 0.08,
        layers: audio.mode === "modular" ? audio.layers : Object.fromEntries(
          Object.entries(audio.layers).map(([name, layer]) =>
            [name, { ...layer, enabled: name === acidSource ? true : layer.enabled, solo: name === acidSource }])),
        filter: { enabled: true, type: "lowpass", cutoff: 600, q: 12, slope: -24 },
        acid: { enabled: true, amount: 0.55, decay: 0.18, accent: 0.45, slide: 0.06 },
        fx: { ...audio.fx, distortion: { enabled: true, amount: 0.35, mix: 0.25 } } })}>Acid preset</button></div>
    <div className="acid-knobs">
      <div className="knob-grid">
        <Knob cv="acid.amount" label="Envelope amount" value={audio.acid.amount} defaultValue={initialAudioSettings.acid.amount} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => setAcid("amount", v)} />
        <Knob cv="acid.decay" label="Filter decay" value={audio.acid.decay} defaultValue={initialAudioSettings.acid.decay} min={0.03} max={2} step={0.01}
          logarithmic unit=" s" onChange={v => setAcid("decay", v)} />
      </div>
      <div className="knob-grid">
        <Knob cv="acid.accent" label="Accent" value={audio.acid.accent} defaultValue={initialAudioSettings.acid.accent}
          min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
          onChange={v => setAcid("accent", v)} />
        <Knob cv="acid.slide" label="Slide" value={audio.acid.slide} defaultValue={initialAudioSettings.acid.slide}
          min={0} max={0.3} step={0.01} unit=" s" onChange={v => setAcid("slide", v)} />
      </div>
    </div>
    {!renderHandle && <p className="hint">Envelope, accent and slide trigger with each melody note; enable the filter. The acid preset sets a resonant low-pass, sawtooth and distortion.</p>}
    {jacks(renderJack, ["acid.amount", "acid.decay", "acid.accent", "acid.slide"])}
  </div>;
  const controls = (renderJack, moduleProps, renderHandle) => <>
    <div className="synth-voice-grid">
    <div className="synth-envelope-stack">
    <section className={`card${renderHandle ? " patch-module patch-module-vcf-envelope" : ""}`}
      {...(renderHandle ? moduleProps("vcf-envelope") : {})}>
      {renderHandle && renderHandle("vcf-envelope", "VCF ADSR")}
      <div className="card-heading">{!renderHandle && <div><p className="eyebrow">FILTER MODULATION</p><h2>VCF ADSR</h2></div>}
        <label className="toggle-title"><input type="checkbox" aria-label="VCF envelope enabled"
          checked={audio.synth.filterEnvelope.enabled}
          onChange={event => setFilterEnvelope("enabled", event.target.checked)} /> Enabled</label></div>
      <div className="knob-grid">
        <Knob cv="vcfEnvelope.amount" label="Amount" value={audio.synth.filterEnvelope.amount}
          defaultValue={initialAudioSettings.synth.filterEnvelope.amount} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => setFilterEnvelope("amount", v)} />
        <Knob cv="vcfEnvelope.attack" label="Attack" value={audio.synth.filterEnvelope.attack}
          defaultValue={initialAudioSettings.synth.filterEnvelope.attack} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => setFilterEnvelope("attack", v)} />
        <Knob cv="vcfEnvelope.decay" label="Decay" value={audio.synth.filterEnvelope.decay}
          defaultValue={initialAudioSettings.synth.filterEnvelope.decay} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => setFilterEnvelope("decay", v)} />
        <Knob cv="vcfEnvelope.sustain" label="Sustain" value={audio.synth.filterEnvelope.sustain}
          defaultValue={initialAudioSettings.synth.filterEnvelope.sustain} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => setFilterEnvelope("sustain", v)} />
        <Knob cv="vcfEnvelope.release" label="Release" value={audio.synth.filterEnvelope.release}
          defaultValue={initialAudioSettings.synth.filterEnvelope.release} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => setFilterEnvelope("release", v)} />
      </div>
      {!renderHandle && <p className="hint">The VCF envelope shapes cutoff for each note. Enable the filter to hear modulation.</p>}
      {jacks(renderJack, ["vcfEnvelope.amount", "vcfEnvelope.attack", "vcfEnvelope.decay",
        "vcfEnvelope.sustain", "vcfEnvelope.release"])}
    </section>
    <section className={`card${renderHandle ? " patch-module patch-module-adsr" : ""}`}
      {...(renderHandle ? moduleProps("adsr") : {})}>
      {renderHandle && renderHandle("adsr", "ADSR")}
      <div className="card-heading">{!renderHandle && <div><p className="eyebrow">AMPLIFIER ENVELOPE</p><h2>ADSR</h2></div>}
        <div className="adsr-caption-row"><span className="pill adsr-caption">Attack · Decay · Sustain · Release</span></div></div>
      <div className="knob-grid">
        <Knob cv="env.attack" label="Attack" value={audio.attack} defaultValue={initialAudioSettings.attack} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => set("attack", v)} />
        <Knob cv="env.decay" label="Decay" value={audio.decay} defaultValue={initialAudioSettings.decay} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => set("decay", v)} />
        <Knob cv="env.sustain" label="Sustain" value={audio.sustain} defaultValue={initialAudioSettings.sustain} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => set("sustain", v)} />
        <Knob cv="env.release" label="Release" value={audio.release} defaultValue={initialAudioSettings.release} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => set("release", v)} />
      </div>
      {!renderHandle && <p className="hint">The envelope starts with each layer. Stop and pause quickly silence all voices; release is used when exporting WAV.</p>}
      {jacks(renderJack, ["env.in", "env.out", "env.cv", "env.gate", "env.attack", "env.decay", "env.sustain", "env.release"])}
    </section>
    </div>
    <section className="card">
      {!renderHandle && <div className="card-heading"><div><p className="eyebrow">OSCILLATOR AND MODULATION</p><h2>VCO · LFO</h2></div>
        <span className="pill">Live controls</span></div>}
      <div className="module-control-grid">
        <section className={`module-control-panel${renderHandle ? " patch-module patch-module-vco" : ""}`}
          {...(renderHandle ? moduleProps("vco") : {})}>
          {renderHandle && renderHandle("vco", "VCO")}
          <div className="module-control-heading">{!renderHandle && <h3>VCO</h3>}
            <label>Waveform
              <select aria-label="Waveform" value={audio.waveform} onChange={e => set("waveform", e.target.value)}>
                <option value="sine">Sine</option><option value="triangle">Triangle</option>
                <option value="square">Square</option><option value="sawtooth">Sawtooth</option><option value="pulse">Pulse</option>
              </select>
            </label>
          </div>
          <div className="knob-grid">
            <Knob cv="vco.octave" label="Octave" value={audio.synth.vco.octave} defaultValue={initialAudioSettings.synth.vco.octave} min={-3} max={3} step={1} digits={0}
              format={v => `${v > 0 ? "+" : ""}${Number(v.toFixed(2))} oct`} onChange={v => setVco("octave", v)} />
            <Knob cv="vco.semitone" label="Semitone" value={audio.synth.vco.semitone} defaultValue={initialAudioSettings.synth.vco.semitone} min={-12} max={12} step={1} digits={0}
              format={v => `${v > 0 ? "+" : ""}${Number(v.toFixed(2))}`} onChange={v => setVco("semitone", v)} />
            <Knob cv="vco.fine" label="Fine tune" value={audio.synth.vco.fine} defaultValue={initialAudioSettings.synth.vco.fine} min={-100} max={100} step={1} digits={0} unit=" ct"
              onChange={v => setVco("fine", v)} />
            <Knob cv="vco.level" label="VCO level" value={audio.synth.vco.level} defaultValue={initialAudioSettings.synth.vco.level} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setVco("level", v)} />
            <Knob cv="vco.pulseWidth" label="Pulse width" value={audio.synth.pulseWidth} defaultValue={initialAudioSettings.synth.pulseWidth} min={0.05} max={0.95} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setSynth("pulseWidth", v)} />
            <Knob cv="vco.portamento" label="Portamento" value={audio.synth.portamento} defaultValue={initialAudioSettings.synth.portamento}
              min={0} max={0.5} step={0.01} format={v => v === 0 ? "Off" : `${v.toFixed(2)} s`}
              onChange={v => setSynth("portamento", v)} />
          </div>
          {jacks(renderJack, ["vco.out", "vco.pitch", "vco.octave", "vco.semitone", "vco.fine", "vco.level", "vco.pulseWidth", "vco.portamento"])}
        </section>
        {renderJack && <section className="module-control-panel patch-module patch-module-vco2" {...moduleProps("vco2")}>
          {renderHandle("vco2", "VCO 2")}
          <div className="module-control-heading">
            <label>Waveform <select aria-label="VCO 2 waveform" value={audio.modules.vco2.waveform}
              onChange={event => setModule("vco2", "waveform", event.target.value)}>
              {["sine", "triangle", "square", "sawtooth", "pulse"].map(type => <option key={type} value={type}>{type}</option>)}
            </select></label>
          </div>
          <div className="knob-grid">
            {[["octave", "Octave", -3, 3, 1], ["semitone", "Semitone", -12, 12, 1],
              ["fine", "Fine tune", -100, 100, 1], ["level", "VCO 2 level", 0, 1, 0.01],
              ["pulseWidth", "Pulse width", 0.05, 0.95, 0.01]].map(([key, label, min, max, step]) =>
              <Knob key={key} cv={`vco2.${key}`} label={label} value={audio.modules.vco2[key]} defaultValue={initialAudioSettings.modules.vco2[key]}
                min={min} max={max} step={step} onChange={value => setModule("vco2", key, value)} />)}
          </div>
          {jacks(renderJack, ["vco2.out", "vco2.pitch", "vco2.octave", "vco2.semitone", "vco2.fine", "vco2.level", "vco2.pulseWidth"])}
        </section>}
        <section className={`module-control-panel${renderHandle ? " patch-module patch-module-sub" : ""}`}
          {...(renderHandle ? moduleProps("sub") : {})}>
          {renderHandle && renderHandle("sub", "SUB")}
          {!renderHandle && <div className="module-control-heading"><h3>SUB</h3></div>}
          <div className="knob-grid">
            <Knob cv="sub.level" label="Sub level" value={audio.synth.subLevel} defaultValue={initialAudioSettings.synth.subLevel} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setSynth("subLevel", v)} />
          </div>
          {jacks(renderJack, ["sub.out", "sub.level"])}
        </section>
        <section className={`module-control-panel${renderHandle ? " patch-module patch-module-noise" : ""}`}
          {...(renderHandle ? moduleProps("noise") : {})}>
          {renderHandle && renderHandle("noise", "Noise")}
          {!renderHandle && <div className="module-control-heading"><h3>NOISE</h3></div>}
          <div className="knob-grid">
            <Knob cv="noise.level" label="Noise mix" value={audio.synth.noiseLevel} defaultValue={initialAudioSettings.synth.noiseLevel} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setSynth("noiseLevel", v)} />
          </div>
          <label className="module-select">Noise color
            <select aria-label="Noise color" value={audio.synth.noiseType} onChange={event => setSynth("noiseType", event.target.value)}>
              <option value="white">White</option><option value="pink">Pink</option><option value="brown">Brown</option>
            </select>
          </label>
          {jacks(renderJack, ["noise.out", "noise.level"])}
        </section>
        <section className={`module-control-panel${renderHandle ? " patch-module patch-module-lfo" : ""}`}
          {...(renderHandle ? moduleProps("lfo") : {})}>
          {renderHandle && renderHandle("lfo", "LFO")}
          <div className="module-control-heading">{!renderHandle && <h3>LFO</h3>}
            <label className="toggle-title"><input type="checkbox" checked={audio.synth.lfo.enabled}
              onChange={event => setLfo("enabled", event.target.checked)} /> Enabled</label>
          </div>
          <div className="module-selects">
            <label>Target <select aria-label="LFO target" value={audio.synth.lfo.target}
              onChange={event => setLfo("target", event.target.value)}>
              <option value="filter">Filter cutoff</option><option value="pitch">Pitch</option>
            </select></label>
            <label>Waveform <select aria-label="LFO waveform" value={audio.synth.lfo.waveform}
              onChange={event => setLfo("waveform", event.target.value)}>
              <option value="sine">Sine</option><option value="triangle">Triangle</option>
              <option value="square">Square</option><option value="sawtooth">Sawtooth</option>
            </select></label>
          </div>
          <div className="knob-grid">
            <Knob cv="lfo.rate" label="Rate" value={audio.synth.lfo.rate} defaultValue={initialAudioSettings.synth.lfo.rate} min={0.05} max={20} step={0.05}
              unit=" Hz" logarithmic digits={2} onChange={v => setLfo("rate", v)} />
            <Knob cv="lfo.depth" label="Depth" value={audio.synth.lfo.depth} defaultValue={initialAudioSettings.synth.lfo.depth} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setLfo("depth", v)} />
          </div>
          {jacks(renderJack, ["lfo.cv", "lfo.rate", "lfo.depth"])}
        </section>
        {renderJack && ["lfo2", "lfo3"].map(id => <section key={id} className={`module-control-panel patch-module patch-module-${id}`} {...moduleProps(id)}>
          {renderHandle(id, id.toUpperCase())}
          <div className="module-control-heading">
            <label className="toggle-title"><input type="checkbox" checked={audio.modules[id].enabled}
              onChange={event => setModule(id, "enabled", event.target.checked)} /> Enabled</label>
          </div>
          <label>Waveform <select aria-label={`${id.toUpperCase()} waveform`} value={audio.modules[id].waveform}
            onChange={event => setModule(id, "waveform", event.target.value)}>
            {["sine", "triangle", "square", "sawtooth"].map(type => <option key={type} value={type}>{type}</option>)}
          </select></label>
          <div className="knob-grid">
            <Knob cv={`${id}.rate`} label="Rate" value={audio.modules[id].rate} defaultValue={initialAudioSettings.modules[id].rate}
              min={0.05} max={20} step={0.05} unit=" Hz" logarithmic digits={2}
              onChange={value => setModule(id, "rate", value)} />
            <Knob cv={`${id}.depth`} label="Depth" value={audio.modules[id].depth} defaultValue={initialAudioSettings.modules[id].depth}
              min={0} max={1} step={0.01} format={value => `${Math.round(value * 100)}%`}
              onChange={value => setModule(id, "depth", value)} />
          </div>
          {jacks(renderJack, [`${id}.cv`, `${id}.rate`, `${id}.depth`])}
        </section>)}
      </div>
      <p className="hint">Double-click any knob to reset it to its default value.</p>
      <p className="hint">VCO controls transposition, tuning, waveform and level. In modular mode, the CV cable determines the LFO target.</p>
    </section>
    </div>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">SOUND PROCESSING</p><h2>Filter & effects</h2></div>
        <span className="pill">All layers</span></div>
      <div className="fx-grid">
        <div className={`fx-card${renderHandle ? " patch-module patch-module-vcf" : ""}`}
          {...(renderHandle ? moduleProps("vcf") : {})}>
          {renderHandle && renderHandle("vcf", "VCF")}
          <label className="toggle-title"><input type="checkbox" checked={audio.filter.enabled}
            aria-label={renderHandle ? "Filter" : undefined} onChange={e => setFilter("enabled", e.target.checked)} /> {renderHandle ? "Enabled" : "Filter"}</label>
          <select aria-label="Filter type" value={audio.filter.type} onChange={e => setFilter("type", e.target.value)}>
            <option value="lowpass">Low-pass</option><option value="highpass">High-pass</option>
            <option value="bandpass">Band-pass</option><option value="notch">Notch</option>
            <option value="lowshelf">Low shelf</option><option value="highshelf">High shelf</option>
            <option value="peaking">Peaking</option><option value="allpass">All-pass</option>
          </select>
          <div className="knob-grid">
            <Knob cv="vcf.cutoff" label="Cutoff" value={audio.filter.cutoff} defaultValue={initialAudioSettings.filter.cutoff} min={40} max={18000} step={10} unit=" Hz"
              logarithmic digits={0} onChange={v => setFilter("cutoff", v)} />
            <Knob cv="vcf.resonance" label="Resonance" value={audio.filter.q} defaultValue={initialAudioSettings.filter.q} min={0.1} max={20} step={0.1}
              logarithmic onChange={v => setFilter("q", v)} />
          </div>
          <label>Slope <select aria-label="Filter slope" value={audio.filter.slope}
            onChange={event => setFilter("slope", Number(event.target.value))}>
            <option value={-12}>12 dB/oct</option><option value={-24}>24 dB/oct</option>
            <option value={-48}>48 dB/oct</option>
          </select></label>
          {!renderHandle && <p className="hint">Digital cascaded filter; 24 dB/oct approximates a ladder response, not an analog replica.</p>}
          {jacks(renderJack, ["vcf.in", "vcf.out", "vcf.cutoff", "vcf.resonance"])}
        </div>
        {renderJack && ["vcf2", "vcf3"].map(id => <div key={id} className={`fx-card patch-module patch-module-${id}`} {...moduleProps(id)}>
          {renderHandle(id, id.toUpperCase())}
          <label className="toggle-title"><input type="checkbox" checked={audio.modules[id].enabled}
            aria-label={id.toUpperCase()} onChange={event => setModule(id, "enabled", event.target.checked)} /> Enabled</label>
          <select aria-label={`${id.toUpperCase()} type`} value={audio.modules[id].type}
            onChange={event => setModule(id, "type", event.target.value)}>
            {["lowpass", "highpass", "bandpass", "notch", "lowshelf", "highshelf", "peaking", "allpass"].map(type =>
              <option key={type} value={type}>{type}</option>)}
          </select>
          <div className="knob-grid">
            <Knob cv={`${id}.cutoff`} label="Cutoff" value={audio.modules[id].cutoff} defaultValue={initialAudioSettings.modules[id].cutoff}
              min={40} max={18000} step={10} unit=" Hz" logarithmic digits={0}
              onChange={value => setModule(id, "cutoff", value)} />
            <Knob cv={`${id}.resonance`} label="Resonance" value={audio.modules[id].q} defaultValue={initialAudioSettings.modules[id].q}
              min={0.1} max={20} step={0.1} logarithmic onChange={value => setModule(id, "q", value)} />
          </div>
          <label>Slope <select aria-label={`${id.toUpperCase()} slope`} value={audio.modules[id].slope}
            onChange={event => setModule(id, "slope", Number(event.target.value))}>
            <option value={-12}>12 dB/oct</option><option value={-24}>24 dB/oct</option>
            <option value={-48}>48 dB/oct</option>
          </select></label>
          {jacks(renderJack, [`${id}.in`, `${id}.out`, `${id}.cutoff`, `${id}.resonance`])}
        </div>)}
        <div className={`fx-card${renderHandle ? " patch-module patch-module-vca" : ""}`}
          {...(renderHandle ? moduleProps("vca") : {})}>
          {renderHandle && renderHandle("vca", "VCA")}
          {!renderHandle && <strong>VCA · output level</strong>}
          <div className="knob-grid">
            <Knob cv="vca.level" label="VCA level" value={audio.synth.vca.level} defaultValue={initialAudioSettings.synth.vca.level} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setVca("level", v)} />
          </div>
          {!renderHandle && <p className="hint">Connect ADSR and LFO CV to VCA jacks in the modular patchbay.</p>}
          {jacks(renderJack, ["vca.in", "vca.out", "vca.level"])}
        </div>
        {renderJack && ["vca2", "vca3"].map(id => <div className={`fx-card patch-module patch-module-${id}`} key={id} {...moduleProps(id)}>
          {renderHandle(id, id.toUpperCase())}
          <Knob cv={`${id}.level`} label={`${id.toUpperCase()} level`} value={audio.modules[id].level}
            defaultValue={initialAudioSettings.modules[id].level} min={0} max={1} step={0.01}
            format={v => `${Math.round(v * 100)}%`} onChange={v => setModule(id, "level", v)} />
          {jacks(renderJack, [`${id}.in`, `${id}.out`, `${id}.level`])}
        </div>)}
        {renderJack && <div className="fx-card patch-module patch-module-vcamixer" {...moduleProps("vcamixer")}>
          {renderHandle("vcamixer", "VCA mixer")}
          <div className="knob-grid">{audio.modules.vcaMixer.levels.map((level, index) =>
            <Knob cv={`vcaMixer.ch${index + 1}.level`} label={`VCA mixer channel ${index + 1} level`} value={level}
              key={index}
              defaultValue={1} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={value => onAudio({ ...audio,
                modules: { ...audio.modules, vcaMixer: { levels: audio.modules.vcaMixer.levels.map(
                  (current, i) => i === index ? value : current) } } })} />
          )}</div>
          {jacks(renderJack, [...audio.modules.vcaMixer.levels.flatMap((_, index) =>
            [`vcaMixer.ch${index + 1}.in`, `vcaMixer.ch${index + 1}.level`]), "vcaMixer.out"])}
        </div>}
        <div className={`fx-card${renderHandle ? " patch-module patch-module-eq" : ""}`}
          {...(renderHandle ? moduleProps("eq") : {})}>
          {renderHandle && renderHandle("eq", "EQ")}
          {!renderHandle && <strong>Three-band EQ</strong>}
          <div className="knob-grid">
            <Knob cv="eq.low" label="Low" value={audio.eq.low} defaultValue={initialAudioSettings.eq.low}
              min={-18} max={18} step={0.5} unit=" dB" onChange={v => setEq("low", v)} />
            <Knob cv="eq.mid" label="Mid" value={audio.eq.mid} defaultValue={initialAudioSettings.eq.mid}
              min={-18} max={18} step={0.5} unit=" dB" onChange={v => setEq("mid", v)} />
            <Knob cv="eq.high" label="High" value={audio.eq.high} defaultValue={initialAudioSettings.eq.high}
              min={-18} max={18} step={0.5} unit=" dB" onChange={v => setEq("high", v)} />
            <Knob cv="eq.lowFrequency" label="Low crossover" value={audio.eq.lowFrequency} defaultValue={initialAudioSettings.eq.lowFrequency}
              min={40} max={950} step={10} unit=" Hz" logarithmic digits={0} onChange={v => setEq("lowFrequency", v)} />
            <Knob cv="eq.highFrequency" label="High crossover" value={audio.eq.highFrequency} defaultValue={initialAudioSettings.eq.highFrequency}
              min={1000} max={12000} step={50} unit=" Hz" logarithmic digits={0} onChange={v => setEq("highFrequency", v)} />
          </div>
          {jacks(renderJack, ["eq.low", "eq.mid", "eq.high", "eq.lowFrequency", "eq.highFrequency"])}
        </div>
        {["distortion", "chorus", "phaser", "delay", "reverb", "gate"].map(name => {
          const fx = audio.fx[name];
          const labels = { distortion: "Distortion", chorus: "Chorus", phaser: "Phaser", delay: "Delay", reverb: "Reverb", gate: "Trance gate" };
          const ports = {
            distortion: ["distortion.drive", "distortion.mix"],
            chorus: ["chorus.rate", "chorus.depth", "chorus.mix"], phaser: ["phaser.rate", "phaser.mix"],
            delay: ["delay.time", "delay.feedback", "delay.mix"],
            reverb: ["reverb.room", "reverb.mix"], gate: ["gate.depth"],
          };
          return <div className={`fx-card${renderHandle ? ` patch-module patch-module-${name}` : ""}`} key={name}
            {...(renderHandle ? moduleProps(name) : {})}>
            {renderHandle && renderHandle(name, labels[name])}
            <label className="toggle-title"><input type="checkbox" checked={fx.enabled}
              aria-label={renderHandle ? labels[name] : undefined} onChange={e => setFx(name, "enabled", e.target.checked)} /> {renderHandle ? "Enabled" : labels[name]}</label>
            {name === "distortion" && <div className="knob-grid">
              <Knob cv="distortion.drive" label="Drive" value={fx.amount} defaultValue={initialAudioSettings.fx.distortion.amount}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "amount", v)} />
              <Knob cv="distortion.mix" label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx.distortion.mix}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "mix", v)} />
            </div>}
            {(name === "chorus" || name === "phaser") && <div className="knob-grid">
              <Knob cv={`${name}.rate`} label="Rate" value={fx.rate} defaultValue={initialAudioSettings.fx[name].rate}
                min={0.1} max={8} step={0.1} unit=" Hz" logarithmic
                onChange={v => setFx(name, "rate", v)} />
              {"depth" in fx && <Knob cv={`${name}.depth`} label="Depth" value={fx.depth}
                defaultValue={initialAudioSettings.fx.chorus.depth} min={0} max={1} step={0.01}
                format={v => `${Math.round(v * 100)}%`} onChange={v => setFx(name, "depth", v)} />}
              <Knob cv={`${name}.mix`} label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx[name].mix}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "mix", v)} />
            </div>}
            {name === "delay" && <>
              <label className="inline-controls"><input type="checkbox" checked={fx.sync} onChange={e => setFx(name, "sync", e.target.checked)} /> Sync to BPM (1/8)</label>
              <div className="knob-grid">
                <Knob cv="delay.time" label="Time" value={fx.time} defaultValue={initialAudioSettings.fx.delay.time}
                  min={0.05} max={1.5} step={0.01} unit=" s" logarithmic onChange={v => setFx(name, "time", v)} />
                <Knob cv="delay.feedback" label="Feedback" value={fx.feedback} defaultValue={initialAudioSettings.fx.delay.feedback}
                  min={0} max={0.85} step={0.01} format={v => `${Math.round(v * 100)}%`}
                  onChange={v => setFx(name, "feedback", v)} />
                <Knob cv="delay.mix" label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx.delay.mix}
                  min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                  onChange={v => setFx(name, "mix", v)} />
              </div>
            </>}
            {name === "reverb" && <div className="knob-grid">
              <Knob cv="reverb.room" label="Room" value={fx.room} defaultValue={initialAudioSettings.fx.reverb.room}
                min={0} max={0.95} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "room", v)} />
              <Knob cv="reverb.mix" label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx.reverb.mix}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "mix", v)} />
            </div>}
            {name === "gate" && <>
              <div className="knob-grid">
                <Knob cv="gate.depth" label="Depth" value={fx.depth} defaultValue={initialAudioSettings.fx.gate.depth}
                  min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                  onChange={v => setFx(name, "depth", v)} />
              </div>
              <label>Rhythm <select value={fx.division} onChange={e => setFx(name, "division", Number(e.target.value))}>
                <option value={1}>1/4</option><option value={2}>1/8</option><option value={4}>1/16</option></select></label>
            </>}
            {jacks(renderJack, ports[name])}
          </div>;
        })}
        {renderJack && <div className="fx-card patch-module patch-module-output" {...moduleProps("output")}>
          {renderHandle("output", "Output")}
          <div className="knob-grid">
            <Knob cv="output.level" label="Master rack" value={audio.master} defaultValue={initialAudioSettings.master}
              min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
              onChange={v => onAudio({ ...audio, master: v })} />
          </div>
          {jacks(renderJack, ["output.in", "output.level"])}
        </div>}
      </div>
      <p className="hint">0 BPM stops melody steps; increase BPM to resume.</p>
      <p className="hint">Changes apply live and are included in WAV export. Gate is rhythmic volume modulation.</p>
      {!renderHandle && acidControls(null)}
    </section>
    <section className={`card${renderHandle ? " patch-module patch-module-tempo" : ""}`}
      {...(renderHandle ? moduleProps("tempo") : {})}>
      {renderHandle && renderHandle("tempo", "Tempo")}
      {!renderHandle && <div className="card-heading"><div><p className="eyebrow">MASTER CLOCK</p><h2>Tempo</h2></div></div>}
      {tempo}
      {jacks(renderJack, ["tempo.bpm", "tempo.clock"])}
    </section>
    {renderHandle && acidControls(renderJack, moduleProps, renderHandle)}
    {renderJack && <section className="patch-module patch-module-molecule" {...moduleProps("molecule")}>
      {renderHandle("molecule", "Molecule output")}
      {jacks(renderJack, ["molecule.out"])}
    </section>}
    {renderJack && <Mixer audio={audio} onAudio={onAudio} renderJack={renderJack} getLevels={getMixerLevels}
      moduleProps={moduleProps} renderHandle={renderHandle} />}
    {(audio.mode === "sequencer" || audio.mode === "modular") && <section className={`card${renderHandle ? " patch-module patch-module-seq" : ""}`}
      {...(renderHandle ? moduleProps("seq") : {})}>
      {renderHandle && renderHandle("seq", "Bass sequencer", undefined, "32 steps")}
      <div className="card-heading">{!renderHandle && <div><p className="eyebrow">MONOPHONIC STEP SEQUENCER</p><h2>32 steps</h2></div>}
        <div className="sequence-selectors">
          <button disabled={busy} onClick={onToggleBass}>{bassPlaying ? "Stop bass" : "Play bass"}</button>
          <select aria-label="Sequencer pattern" value={selectedPattern}
            onChange={event => selectSequencePattern(event.target.value)}>
            <option value="custom">Custom pattern</option>
            {sequencerPatterns.map(pattern => <option key={pattern.id} value={pattern.id}>{pattern.name}</option>)}
          </select>
          <select aria-label="Sequencer length" value={audio.sequencer.length}
            onChange={event => {
              const length = Number(event.target.value);
              if (selectedStep >= length) setSelectedStep(0);
              onAudio({ ...audio, sequencer: { ...audio.sequencer, length } });
            }}>
            {[8, 16, 24, 32].map(length => <option key={length} value={length}>{length} steps</option>)}
          </select>
        </div></div>
      <div className="sequencer-grid">{audio.sequencer.steps.map((step, index) =>
        <button key={index} aria-label={`Step ${index + 1}, ${step.enabled ? "enabled" : "disabled"}, ${sequencerNoteName(step.note)}`}
          aria-pressed={step.enabled} className={`sequencer-step${step.enabled ? " enabled" : ""}${selectedStep === index ? " selected" : ""}${currentNote?.kind === "step" && currentNote.step === index ? " playing" : ""}`}
          onClick={() => { setSelectedStep(index); setStep(index, "enabled", !step.enabled); }}>
          <small>{index + 1}</small><strong>{sequencerNoteName(step.note)}</strong>
          <span>{step.accent ? "A" : ""}{step.slide ? "↗" : ""}</span>
        </button>)}</div>
      <div className="step-editor">
        <label>Edit step {selectedStep + 1}
          <select aria-label={`Step note ${selectedStep + 1}`} value={activeStep.note}
            onChange={event => setStep(selectedStep, "note", Number(event.target.value))}>
            {Array.from({ length: 25 }, (_, note) =>
              <option key={note} value={note}>{sequencerNoteName(note)}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={activeStep.enabled}
          onChange={event => setStep(selectedStep, "enabled", event.target.checked)} /> Enabled</label>
        <label><input type="checkbox" checked={activeStep.accent}
          onChange={event => setStep(selectedStep, "accent", event.target.checked)} /> Accent</label>
        <label><input type="checkbox" checked={activeStep.slide}
          onChange={event => setStep(selectedStep, "slide", event.target.checked)} /> Slide</label>
      </div>
      {!renderHandle && <p className="hint">Choose a pattern or toggle steps and edit their note, accent and slide. The pattern repeats in sync with BPM.</p>}
      <div className="preset-row">
        <button onClick={() => setBassPreset(false)}>TB-303-inspired preset</button>
        <button onClick={() => setBassPreset(true)}>Mother-32-inspired preset</button>
      </div>
      {sequencerJacks(renderJack, ["seq.gate.in"], ["seq.pitch", "seq.gate", "seq.audio"])}
    </section>}
    {renderJack && <section className="card patch-module patch-module-drums" {...moduleProps("drums")}>
      {renderHandle("drums", "Drum sequencer", undefined, "16-step drum sequencer")}
      <div className="sequence-selectors">
        <button disabled={busy} onClick={onToggleDrums}>{drumsPlaying ? "Stop drums" : "Play drums"}</button>
        <select aria-label="Drum pattern" value={selectedDrumPattern} onChange={event => {
          const pattern = drumPatterns.find(item => item.id === event.target.value);
          if (pattern) onAudio({ ...audio, drums: structuredClone(pattern.drums), drumAccents: [...pattern.accents] });
        }}>
          <option value="custom">Custom pattern</option>
          {drumPatterns.map(pattern => <option key={pattern.id} value={pattern.id}>{pattern.name}</option>)}
        </select>
        <button onClick={saveDrums}>Save drum pattern</button>
        <button onClick={loadDrums}>Load drum pattern</button>
      </div>
      {Object.entries({ kick: "Kick", snare: "Snare", closedHat: "Closed hi-hat", openHat: "Open hi-hat" }).map(([name, label]) =>
        <div className="drum-row" key={name}>
          <strong>{label}</strong>
          <Knob cv={`drums.${name}.level`} label={`${label} volume`} value={audio.drumLevels[name]} defaultValue={1}
            min={0} max={1} step={0.01} onChange={value => setDrumLevel(name, value)} />
          <div className="drum-steps">{audio.drums[name].map((enabled, index) =>
            <button key={index} aria-label={`${label} step ${index + 1}`} aria-pressed={enabled}
              className={`drum-step${enabled ? " enabled" : ""}${currentDrumStep === index ? " playing" : ""}`}
              onClick={() => toggleDrumStep(name, index)}>{index + 1}</button>)}</div>
        </div>)}
      <div className="drum-row">
        <strong>Accent</strong>
        <Knob label="Accent volume" value={audio.drumAccentVolume} defaultValue={1.5}
          min={0} max={2} step={0.01} format={value => `${Math.round(value * 100)}%`}
          onChange={value => set("drumAccentVolume", value)} />
        <div className="drum-steps">{audio.drumAccents.map((enabled, index) =>
          <button key={index} aria-label={`Accent step ${index + 1}`} aria-pressed={enabled}
            className={`drum-step drum-accent${enabled ? " enabled" : ""}${currentDrumStep === index ? " playing" : ""}`}
            onClick={() => set("drumAccents", audio.drumAccents.map((accent, step) => step === index ? !accent : accent))}>
            {index + 1}</button>)}</div>
      </div>
      {drumError && <p className="field-error" role="alert">{drumError}</p>}
      {drumMessage && <p className="hint" role="status">{drumMessage}</p>}
      {sequencerJacks(renderJack, ["drums.gate.in", "drums.accent.in",
        ...Object.keys(audio.drums).map(name => `drums.${name}.level`)],
        ["drums.gate", ...Object.keys(audio.drums).flatMap(name =>
        [`drums.${name}.out`, `drums.${name}.gate`]),
        "drums.accent.out", "drums.out"])}
    </section>}
  </>;

  return <>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">PLAY MODE</p><h2>Sound source</h2></div>
        <select aria-label="Play mode" value={audio.mode} onChange={e => set("mode", e.target.value)}>
          <option value="spectrum">Spectrum faithful · simultaneous</option>
          <option value="melody">Melody · looping</option>
          <option value="sequencer">Bass sequencer · 32 steps</option>
          <option value="modular">Modular rack · Eurorack-style</option>
        </select></div>
      <p className="hint">{audio.mode === "modular"
        ? "The modular synth plays VCO, molecular layers or both through patched modules."
        : audio.mode === "sequencer"
        ? "The standalone monophonic sequencer plays selected steps; other enabled layers can play simultaneously."
        : "Melody uses IR peaks when enabled, available and audible under Solo settings; otherwise it plays atoms. Notes map to the C minor scale. Other enabled layers play simultaneously."}</p>
      <div className="melody-note" role="status">{currentNote
        ? currentNote.kind === "step"
          ? `Step ${(currentNote.step ?? 0) + 1} · ${currentNote.note}${currentNote.accent ? " · Accent" : ""}${currentNote.slide ? " · Slide" : ""}`
          : currentNote.kind === "atom"
          ? `Playing ${currentNote.symbol} · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
          : `Playing IR peak ${currentNote.wavenumber.toFixed(1)} cm⁻¹ · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
        : "Current note: —"}</div>
      {audio.mode === "melody" && <p className="hint">To change the melody source, stop playback and press Play again. An IR peak cannot reliably be assigned to an individual atom.</p>}
    </section>
    <Patchbay audio={audio} onAudio={onAudio} spectrum={spectrum} counts={counts} renderControls={controls} />
  </>;
}
