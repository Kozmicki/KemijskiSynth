import { useState } from "react";
import { initialAudioSettings } from "../audio/audioEngine.js";
import { sequencerPatterns } from "../audio/melody.js";
import Knob from "./Knob.js";
import MixEngine from "./MixEngine.js";
import Patchbay from "./Patchbay.js";

const sequencerNotes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

function sequencerNoteName(note) {
  const midi = 36 + note;
  return `${sequencerNotes[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

export default function Synthesizer({ audio, onAudio, spectrum, counts, currentNote }) {
  const [selectedStep, setSelectedStep] = useState(0);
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
  const setFilterEnvelope = (key, value) => onAudio({ ...audio,
    synth: { ...audio.synth, filterEnvelope: { ...audio.synth.filterEnvelope, [key]: value } } });
  const setEq = (key, value) => onAudio({ ...audio, eq: { ...audio.eq, [key]: value } });
  const setStep = (index, key, value) => onAudio({ ...audio,
    sequencer: { ...audio.sequencer, steps: audio.sequencer.steps.map((step, stepIndex) =>
      stepIndex === index ? { ...step, [key]: value } : step) } });
  const setFx = (name, key, value) => onAudio({ ...audio,
    fx: { ...audio.fx, [name]: { ...audio.fx[name], [key]: value } } });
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
    const layers = Object.fromEntries(Object.entries(audio.layers).map(([name, layer]) =>
      [name, { ...layer, enabled: name === "atoms" ? true : layer.enabled, solo: name === "atoms" }]));
    onAudio({ ...audio, mode: "sequencer", waveform: mother ? "pulse" : "sawtooth",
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
  const tempo = <div className="tempo-control">
    <Knob label="Tempo melodije i efekata" value={audio.bpm} defaultValue={initialAudioSettings.bpm}
      min={0} max={300} step={1} unit=" BPM" digits={0} onChange={v => set("bpm", v)} />
  </div>;
  const controls = renderJack => <>
    {(audio.mode === "sequencer" || audio.mode === "modular") && <section className={`card${renderJack ? " patch-module patch-module-seq" : ""}`}>
      <div className="card-heading"><div><p className="eyebrow">MONOFONI STEP SEQUENCER</p><h2>32 koraka</h2></div>
        <div className="sequence-selectors">
          <select aria-label="Sekvencer pattern" value={selectedPattern}
            onChange={event => selectSequencePattern(event.target.value)}>
            <option value="custom">Ručno uređeni obrazac</option>
            {sequencerPatterns.map(pattern => <option key={pattern.id} value={pattern.id}>{pattern.name}</option>)}
          </select>
          <select aria-label="Duljina sekvencera" value={audio.sequencer.length}
            onChange={event => {
              const length = Number(event.target.value);
              if (selectedStep >= length) setSelectedStep(0);
              onAudio({ ...audio, sequencer: { ...audio.sequencer, length } });
            }}>
            {[8, 16, 24, 32].map(length => <option key={length} value={length}>{length} koraka</option>)}
          </select>
        </div></div>
      <div className="sequencer-grid">{audio.sequencer.steps.map((step, index) =>
        <button key={index} aria-label={`Korak ${index + 1}, ${step.enabled ? "uključen" : "isključen"}, ${sequencerNoteName(step.note)}`}
          aria-pressed={step.enabled} className={`sequencer-step${step.enabled ? " enabled" : ""}${selectedStep === index ? " selected" : ""}${currentNote?.kind === "step" && currentNote.step === index ? " playing" : ""}`}
          onClick={() => { setSelectedStep(index); setStep(index, "enabled", !step.enabled); }}>
          <small>{index + 1}</small><strong>{sequencerNoteName(step.note)}</strong>
          <span>{step.accent ? "A" : ""}{step.slide ? "↗" : ""}</span>
        </button>)}</div>
      <div className="step-editor">
        <label>Uredi korak {selectedStep + 1}
          <select aria-label={`Nota koraka ${selectedStep + 1}`} value={activeStep.note}
            onChange={event => setStep(selectedStep, "note", Number(event.target.value))}>
            {Array.from({ length: 25 }, (_, note) =>
              <option key={note} value={note}>{sequencerNoteName(note)}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={activeStep.enabled}
          onChange={event => setStep(selectedStep, "enabled", event.target.checked)} /> Uključen</label>
        <label><input type="checkbox" checked={activeStep.accent}
          onChange={event => setStep(selectedStep, "accent", event.target.checked)} /> Accent</label>
        <label><input type="checkbox" checked={activeStep.slide}
          onChange={event => setStep(selectedStep, "slide", event.target.checked)} /> Slide</label>
      </div>
      <p className="hint">Odaberite gotov obrazac ili klikom uključite/isključite korake i uredite notu, accent i slide. Obrazac se ponavlja sinkronizirano s BPM-om.</p>
      <div className="preset-row">
        <button onClick={() => setBassPreset(false)}>TB-303-inspired preset</button>
        <button onClick={() => setBassPreset(true)}>Mother-32-inspired preset</button>
      </div>
      {renderJack && tempo}
      {jacks(renderJack, ["seq.pitch", "seq.gate"])}
    </section>}
    {audio.mode !== "modular" && <MixEngine audio={audio} onAudio={onAudio} spectrum={spectrum} counts={counts} />}
    <div className="synth-voice-grid">
    <div className="synth-envelope-stack">
    {audio.mode !== "modular" && <section className="card">
      <div className="card-heading"><div><p className="eyebrow">MODULACIJA FILTERA</p><h2>VCF ADSR</h2></div>
        <label className="toggle-title"><input type="checkbox" aria-label="VCF envelope uključena"
          checked={audio.synth.filterEnvelope.enabled}
          onChange={event => setFilterEnvelope("enabled", event.target.checked)} /> Uključen</label></div>
      <div className="knob-grid">
        <Knob label="Amount" value={audio.synth.filterEnvelope.amount}
          defaultValue={initialAudioSettings.synth.filterEnvelope.amount} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => setFilterEnvelope("amount", v)} />
        <Knob label="Attack" value={audio.synth.filterEnvelope.attack}
          defaultValue={initialAudioSettings.synth.filterEnvelope.attack} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => setFilterEnvelope("attack", v)} />
        <Knob label="Decay" value={audio.synth.filterEnvelope.decay}
          defaultValue={initialAudioSettings.synth.filterEnvelope.decay} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => setFilterEnvelope("decay", v)} />
        <Knob label="Sustain" value={audio.synth.filterEnvelope.sustain}
          defaultValue={initialAudioSettings.synth.filterEnvelope.sustain} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => setFilterEnvelope("sustain", v)} />
        <Knob label="Release" value={audio.synth.filterEnvelope.release}
          defaultValue={initialAudioSettings.synth.filterEnvelope.release} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => setFilterEnvelope("release", v)} />
      </div>
      <p className="hint">VCF omotnica oblikuje cutoff po svakom tonu. Uključi filter da bi se čula modulacija.</p>
    </section>}
    <section className={`card${renderJack ? " patch-module patch-module-adsr" : ""}`}>
      <div className="card-heading"><div><p className="eyebrow">OMOTNICA POJAČALA</p><h2>ADSR</h2></div>
        <span className="pill">Attack · Decay · Sustain · Release</span></div>
      <div className="knob-grid">
        <Knob label="Attack" value={audio.attack} defaultValue={initialAudioSettings.attack} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => set("attack", v)} />
        <Knob label="Decay" value={audio.decay} defaultValue={initialAudioSettings.decay} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => set("decay", v)} />
        <Knob label="Sustain" value={audio.sustain} defaultValue={initialAudioSettings.sustain} min={0} max={1} step={0.01}
          format={v => `${Math.round(v * 100)}%`} onChange={v => set("sustain", v)} />
        <Knob label="Release" value={audio.release} defaultValue={initialAudioSettings.release} min={0.01} max={3} step={0.01} unit=" s"
          logarithmic digits={2} onChange={v => set("release", v)} />
      </div>
      <p className="hint">Omotnica se aktivira pri pokretanju sloja. STOP i pauza brzo gase sve glasove; release se koristi pri WAV izvozu.</p>
      {jacks(renderJack, ["env.in", "env.out", "env.cv", "env.gate", "env.attack", "env.decay", "env.sustain", "env.release"])}
    </section>
    </div>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">OSCILATOR I MODULACIJA</p><h2>VCO · LFO</h2></div>
        <span className="pill">Kontrole uživo</span></div>
      <div className="module-control-grid">
        <section className={`module-control-panel${renderJack ? " patch-module patch-module-vco" : ""}`}>
          <div className="module-control-heading"><h3>VCO</h3>
            <label>Valni oblik
              <select aria-label="Valni oblik" value={audio.waveform} onChange={e => set("waveform", e.target.value)}>
                <option value="sine">Sine</option><option value="triangle">Triangle</option>
                <option value="square">Square</option><option value="sawtooth">Sawtooth</option><option value="pulse">Pulse</option>
              </select>
            </label>
          </div>
          <div className="knob-grid">
            <Knob label="Octave" value={audio.synth.vco.octave} defaultValue={initialAudioSettings.synth.vco.octave} min={-3} max={3} step={1} digits={0}
              format={v => `${v > 0 ? "+" : ""}${v} oct`} onChange={v => setVco("octave", v)} />
            <Knob label="Semitone" value={audio.synth.vco.semitone} defaultValue={initialAudioSettings.synth.vco.semitone} min={-12} max={12} step={1} digits={0}
              format={v => `${v > 0 ? "+" : ""}${v}`} onChange={v => setVco("semitone", v)} />
            <Knob label="Fine tune" value={audio.synth.vco.fine} defaultValue={initialAudioSettings.synth.vco.fine} min={-100} max={100} step={1} digits={0} unit=" ct"
              onChange={v => setVco("fine", v)} />
            <Knob label="VCO level" value={audio.synth.vco.level} defaultValue={initialAudioSettings.synth.vco.level} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setVco("level", v)} />
            <Knob label="Pulse width" value={audio.synth.pulseWidth} defaultValue={initialAudioSettings.synth.pulseWidth} min={0.05} max={0.95} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setSynth("pulseWidth", v)} />
            <Knob label="Portamento" value={audio.synth.portamento} defaultValue={initialAudioSettings.synth.portamento}
              min={0} max={0.5} step={0.01} format={v => v === 0 ? "Off" : `${v.toFixed(2)} s`}
              onChange={v => setSynth("portamento", v)} />
          </div>
          {jacks(renderJack, ["vco.out", "vco.pitch"])}
        </section>
        <section className={`module-control-panel${renderJack ? " patch-module patch-module-sub" : ""}`}>
          <div className="module-control-heading"><h3>SUB</h3></div>
          <div className="knob-grid">
            <Knob label="Sub level" value={audio.synth.subLevel} defaultValue={initialAudioSettings.synth.subLevel} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setSynth("subLevel", v)} />
          </div>
          {jacks(renderJack, ["sub.out"])}
        </section>
        <section className={`module-control-panel${renderJack ? " patch-module patch-module-noise" : ""}`}>
          <div className="module-control-heading"><h3>NOISE</h3></div>
          <div className="knob-grid">
            <Knob label="Noise mix" value={audio.synth.noiseLevel} defaultValue={initialAudioSettings.synth.noiseLevel} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setSynth("noiseLevel", v)} />
          </div>
          <label className="module-select">Noise color
            <select aria-label="Noise color" value={audio.synth.noiseType} onChange={event => setSynth("noiseType", event.target.value)}>
              <option value="white">White</option><option value="pink">Pink</option><option value="brown">Brown</option>
            </select>
          </label>
          {jacks(renderJack, ["noise.out"])}
        </section>
        <section className={`module-control-panel${renderJack ? " patch-module patch-module-lfo" : ""}`}>
          <div className="module-control-heading"><h3>LFO</h3>
            <label className="toggle-title"><input type="checkbox" checked={audio.synth.lfo.enabled}
              onChange={event => setLfo("enabled", event.target.checked)} /> Uključen</label>
          </div>
          <div className="module-selects">
            <label>Odredište <select aria-label="LFO odredište" value={audio.synth.lfo.target}
              onChange={event => setLfo("target", event.target.value)}>
              <option value="filter">Filter cutoff</option><option value="pitch">Pitch</option>
            </select></label>
            <label>Valni oblik <select aria-label="LFO valni oblik" value={audio.synth.lfo.waveform}
              onChange={event => setLfo("waveform", event.target.value)}>
              <option value="sine">Sine</option><option value="triangle">Triangle</option>
              <option value="square">Square</option><option value="sawtooth">Sawtooth</option>
            </select></label>
          </div>
          <div className="knob-grid">
            <Knob label="Rate" value={audio.synth.lfo.rate} defaultValue={initialAudioSettings.synth.lfo.rate} min={0.05} max={20} step={0.05}
              unit=" Hz" logarithmic digits={2} onChange={v => setLfo("rate", v)} />
            <Knob label="Depth" value={audio.synth.lfo.depth} defaultValue={initialAudioSettings.synth.lfo.depth} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setLfo("depth", v)} />
          </div>
          {jacks(renderJack, ["lfo.cv", "lfo.rate"])}
        </section>
      </div>
      <p className="hint">Dvoklik na bilo koji potenciometar vraća ga na tvorničku vrijednost.</p>
      <p className="hint">VCO kontrolira transpoziciju, ugađanje, valni oblik i razinu. U ostalim načinima LFO odredište biraš ovdje; u modularnom načinu cilj određuje CV kabel.</p>
    </section>
    </div>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">OBRADA ZVUKA</p><h2>Filter i efekti</h2></div>
        <span className="pill">Svi slojevi</span></div>
      <div className="acid-controls">
        <div className="card-heading"><label className="toggle-title"><input type="checkbox" checked={audio.acid.enabled}
          onChange={e => setAcid("enabled", e.target.checked)} /> Acid omotnica filtera</label>
          <button onClick={() => onAudio({ ...audio, mode: "melody", waveform: "sawtooth",
            attack: 0.01, decay: 0.15, sustain: 0.35, release: 0.08,
            layers: Object.fromEntries(Object.entries(audio.layers).map(([name, layer]) =>
              [name, { ...layer, enabled: name === acidSource ? true : layer.enabled, solo: name === acidSource }])),
            filter: { enabled: true, type: "lowpass", cutoff: 600, q: 12, slope: -24 },
            acid: { enabled: true, amount: 0.55, decay: 0.18, accent: 0.45, slide: 0.06 },
            fx: { ...audio.fx, distortion: { enabled: true, amount: 0.35, mix: 0.25 } } })}>Acid preset</button></div>
        <div className="knob-grid">
          <Knob label="Envelope amount" value={audio.acid.amount} defaultValue={initialAudioSettings.acid.amount} min={0} max={1} step={0.01}
            format={v => `${Math.round(v * 100)}%`} onChange={v => setAcid("amount", v)} />
          <Knob label="Filter decay" value={audio.acid.decay} defaultValue={initialAudioSettings.acid.decay} min={0.03} max={2} step={0.01}
            logarithmic unit=" s" onChange={v => setAcid("decay", v)} />
        </div>
        <div className="knob-grid">
          <Knob label="Accent" value={audio.acid.accent} defaultValue={initialAudioSettings.acid.accent}
            min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
            onChange={v => setAcid("accent", v)} />
          <Knob label="Slide" value={audio.acid.slide} defaultValue={initialAudioSettings.acid.slide}
            min={0} max={0.3} step={0.01} unit=" s" onChange={v => setAcid("slide", v)} />
        </div>
        <p className="hint">Omotnica, accent i slide pokreću se sa svakim tonom melodije; uključite filter. Acid preset postavlja rezonantni low-pass, pilu i distortion.</p>
      </div>
      <div className="fx-grid">
        <div className={`fx-card${renderJack ? " patch-module patch-module-vcf" : ""}`}>
          <label className="toggle-title"><input type="checkbox" checked={audio.filter.enabled} onChange={e => setFilter("enabled", e.target.checked)} /> Filter</label>
          <select aria-label="Vrsta filtera" value={audio.filter.type} onChange={e => setFilter("type", e.target.value)}>
            <option value="lowpass">Low-pass</option><option value="highpass">High-pass</option>
            <option value="bandpass">Band-pass</option><option value="notch">Notch</option>
            <option value="lowshelf">Low shelf</option><option value="highshelf">High shelf</option>
            <option value="peaking">Peaking</option><option value="allpass">All-pass</option>
          </select>
          <div className="knob-grid">
            <Knob label="Cutoff" value={audio.filter.cutoff} defaultValue={initialAudioSettings.filter.cutoff} min={40} max={18000} step={10} unit=" Hz"
              logarithmic digits={0} onChange={v => setFilter("cutoff", v)} />
            <Knob label="Rezonancija" value={audio.filter.q} defaultValue={initialAudioSettings.filter.q} min={0.1} max={20} step={0.1}
              logarithmic onChange={v => setFilter("q", v)} />
          </div>
          <label>Nagib <select aria-label="Nagib filtera" value={audio.filter.slope}
            onChange={event => setFilter("slope", Number(event.target.value))}>
            <option value={-12}>12 dB/oct</option><option value={-24}>24 dB/oct</option>
            <option value={-48}>48 dB/oct</option>
          </select></label>
          <p className="hint">Digitalni kaskadni filter; 24 dB/oct približava ladder odziv, nije analogna replika.</p>
          {jacks(renderJack, ["vcf.in", "vcf.out", "vcf.cutoff", "vcf.resonance"])}
        </div>
        <div className={`fx-card${renderJack ? " patch-module patch-module-vca" : ""}`}>
          <strong>VCA · razina izlaza</strong>
          <div className="knob-grid">
            <Knob label="VCA level" value={audio.synth.vca.level} defaultValue={initialAudioSettings.synth.vca.level} min={0} max={1} step={0.01}
              format={v => `${Math.round(v * 100)}%`} onChange={v => setVca("level", v)} />
          </div>
          <p className="hint">ADSR i LFO CV ulaze poveži na VCA jackove u modularnom patchbayu.</p>
          {jacks(renderJack, ["vca.in", "vca.out", "vca.level"])}
        </div>
        <div className={`fx-card${renderJack ? " patch-module patch-module-eq" : ""}`}>
          <strong>Tro-pojasni EQ</strong>
          <div className="knob-grid">
            <Knob label="Niski" value={audio.eq.low} defaultValue={initialAudioSettings.eq.low}
              min={-18} max={18} step={0.5} unit=" dB" onChange={v => setEq("low", v)} />
            <Knob label="Srednji" value={audio.eq.mid} defaultValue={initialAudioSettings.eq.mid}
              min={-18} max={18} step={0.5} unit=" dB" onChange={v => setEq("mid", v)} />
            <Knob label="Visoki" value={audio.eq.high} defaultValue={initialAudioSettings.eq.high}
              min={-18} max={18} step={0.5} unit=" dB" onChange={v => setEq("high", v)} />
            <Knob label="Niski prijelaz" value={audio.eq.lowFrequency} defaultValue={initialAudioSettings.eq.lowFrequency}
              min={40} max={950} step={10} unit=" Hz" logarithmic digits={0} onChange={v => setEq("lowFrequency", v)} />
            <Knob label="Visoki prijelaz" value={audio.eq.highFrequency} defaultValue={initialAudioSettings.eq.highFrequency}
              min={1000} max={12000} step={50} unit=" Hz" logarithmic digits={0} onChange={v => setEq("highFrequency", v)} />
          </div>
          {jacks(renderJack, ["eq.low", "eq.mid", "eq.high", "eq.lowFrequency", "eq.highFrequency"])}
        </div>
        {["distortion", "chorus", "phaser", "delay", "reverb", "gate"].map(name => {
          const fx = audio.fx[name];
          const labels = { distortion: "Distortion", chorus: "Chorus", phaser: "Phaser", delay: "Delay", reverb: "Reverb", gate: "Trance gate" };
          const ports = {
            distortion: ["distortion.drive", "distortion.mix"],
            chorus: ["chorus.rate", "chorus.mix"], phaser: ["phaser.rate", "phaser.mix"],
            delay: ["delay.time", "delay.feedback", "delay.mix"],
            reverb: ["reverb.room", "reverb.mix"], gate: ["gate.depth"],
          };
          return <div className={`fx-card${renderJack ? ` patch-module patch-module-${name}` : ""}`} key={name}>
            <label className="toggle-title"><input type="checkbox" checked={fx.enabled} onChange={e => setFx(name, "enabled", e.target.checked)} /> {labels[name]}</label>
            {name === "distortion" && <div className="knob-grid">
              <Knob label="Drive" value={fx.amount} defaultValue={initialAudioSettings.fx.distortion.amount}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "amount", v)} />
              <Knob label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx.distortion.mix}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "mix", v)} />
            </div>}
            {(name === "chorus" || name === "phaser") && <div className="knob-grid">
              <Knob label="Rate" value={fx.rate} defaultValue={initialAudioSettings.fx[name].rate}
                min={0.1} max={8} step={0.1} unit=" Hz" logarithmic
                onChange={v => setFx(name, "rate", v)} />
              {"depth" in fx && <Knob label="Depth" value={fx.depth}
                defaultValue={initialAudioSettings.fx.chorus.depth} min={0} max={1} step={0.01}
                format={v => `${Math.round(v * 100)}%`} onChange={v => setFx(name, "depth", v)} />}
              <Knob label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx[name].mix}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "mix", v)} />
            </div>}
            {name === "delay" && <>
              <label className="inline-controls"><input type="checkbox" checked={fx.sync} onChange={e => setFx(name, "sync", e.target.checked)} /> Sinkronizacija s BPM (1/8)</label>
              <div className="knob-grid">
                <Knob label="Vrijeme" value={fx.time} defaultValue={initialAudioSettings.fx.delay.time}
                  min={0.05} max={1.5} step={0.01} unit=" s" logarithmic onChange={v => setFx(name, "time", v)} />
                <Knob label="Feedback" value={fx.feedback} defaultValue={initialAudioSettings.fx.delay.feedback}
                  min={0} max={0.85} step={0.01} format={v => `${Math.round(v * 100)}%`}
                  onChange={v => setFx(name, "feedback", v)} />
                <Knob label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx.delay.mix}
                  min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                  onChange={v => setFx(name, "mix", v)} />
              </div>
            </>}
            {name === "reverb" && <div className="knob-grid">
              <Knob label="Prostor" value={fx.room} defaultValue={initialAudioSettings.fx.reverb.room}
                min={0} max={0.95} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "room", v)} />
              <Knob label="Mix" value={fx.mix} defaultValue={initialAudioSettings.fx.reverb.mix}
                min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                onChange={v => setFx(name, "mix", v)} />
            </div>}
            {name === "gate" && <>
              <div className="knob-grid">
                <Knob label="Dubina" value={fx.depth} defaultValue={initialAudioSettings.fx.gate.depth}
                  min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
                  onChange={v => setFx(name, "depth", v)} />
              </div>
              <label>Ritam <select value={fx.division} onChange={e => setFx(name, "division", Number(e.target.value))}>
                <option value={1}>1/4</option><option value={2}>1/8</option><option value={4}>1/16</option></select></label>
            </>}
            {jacks(renderJack, ports[name])}
          </div>;
        })}
        {renderJack && <div className="fx-card patch-module patch-module-output">
          <strong>OUTPUT · master</strong>
          <div className="knob-grid">
            <Knob label="Master rack" value={audio.master} defaultValue={initialAudioSettings.master}
              min={0} max={1} step={0.01} format={v => `${Math.round(v * 100)}%`}
              onChange={v => onAudio({ ...audio, master: v })} />
          </div>
          {jacks(renderJack, ["output.in", "output.level"])}
        </div>}
      </div>
      {!renderJack && tempo}
      <p className="hint">0 BPM zaustavlja korake melodije; povećajte BPM za nastavak.</p>
      <p className="hint">Promjene djeluju uživo i uključene su u WAV izvoz. Gate je ritmička modulacija glasnoće.</p>
    </section>
  </>;

  return <>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">NAČIN SVIRANJA</p><h2>Izvor zvuka</h2></div>
        <select aria-label="Način sviranja" value={audio.mode} onChange={e => set("mode", e.target.value)}>
          <option value="spectrum">Vjerno spektru · istodobno</option>
          <option value="melody">Melodija · ponavljanje</option>
          <option value="sequencer">Bass sekvencer · 32 koraka</option>
          <option value="modular">Modularni rack · Eurorack-style</option>
        </select></div>
      <p className="hint">{audio.mode === "modular"
        ? "Modularni synth svira VCO, molekulske slojeve ili oba izvora kroz patchirane module."
        : audio.mode === "sequencer"
        ? "Samostalni monofoni sekvencer svira odabrane korake; drugi uključeni slojevi mogu svirati istodobno."
        : "Melodija koristi IR vrhove ako su uključeni, dostupni i čujni prema Solo postavkama; inače svira atome. Tonovi se preslikavaju u C-mol ljestvicu. Drugi uključeni slojevi sviraju istodobno."}</p>
      <div className="melody-note" role="status">{currentNote
        ? currentNote.kind === "step"
          ? `Korak ${(currentNote.step ?? 0) + 1} · ${currentNote.note}${currentNote.accent ? " · Accent" : ""}${currentNote.slide ? " · Slide" : ""}`
          : currentNote.kind === "atom"
          ? `Svira ${currentNote.symbol} · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
          : `Svira IR vrh ${currentNote.wavenumber.toFixed(1)} cm⁻¹ · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
        : "Trenutačni ton: —"}</div>
      {audio.mode === "melody" && <p className="hint">Za promjenu izvora melodije zaustavite reprodukciju i ponovno pritisnite Play. IR vrh nije moguće pouzdano pripisati pojedinom atomu.</p>}
    </section>
    {audio.mode === "modular"
      ? <Patchbay audio={audio} onAudio={onAudio} spectrum={spectrum} counts={counts} renderControls={controls} />
      : controls(null)}
  </>;
}
