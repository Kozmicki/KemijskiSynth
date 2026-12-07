import { useLayoutEffect, useRef, useState } from "react";
import { patchPorts, patchPresets, validatePatchCables } from "../audio/patchbay.js";

const modules = [
  ["VCO", ["vco.out", "vco.pitch"]],
  ["SUB", ["sub.out"]],
  ["NOISE", ["noise.out"]],
  ["MOLECULE", ["molecule.out", "molecule.atoms.out", "molecule.peaks.out", "molecule.background.out"]],
  ["MIXER", ["mixer.in", "mixer.out"]],
  ["ADSR", ["env.in", "env.out", "env.cv", "env.gate", "env.attack", "env.decay", "env.sustain", "env.release"]],
  ["LFO", ["lfo.cv", "lfo.rate"]],
  ["SEQ", ["seq.pitch", "seq.gate"]],
  ["VCF", ["vcf.in", "vcf.out", "vcf.cutoff", "vcf.resonance"]],
  ["VCA", ["vca.in", "vca.out", "vca.level"]],
  ["EQ", ["eq.low", "eq.mid", "eq.high", "eq.lowFrequency", "eq.highFrequency"]],
  ["DISTORTION", ["distortion.drive", "distortion.mix"]],
  ["CHORUS", ["chorus.rate", "chorus.mix"]],
  ["PHASER", ["phaser.rate", "phaser.mix"]],
  ["DELAY", ["delay.time", "delay.feedback", "delay.mix"]],
  ["REVERB", ["reverb.room", "reverb.mix"]],
  ["GATE", ["gate.depth"]],
  ["OUTPUT", ["output.in", "output.level"]],
];

const portById = new Map(patchPorts.map(port => [port.id, port]));
const cableColors = { audio: "#83a9ff", cv: "#e5b86b", gate: "#d99bff" };

function cablePath(start, end) {
  const bend = Math.max(38, Math.abs(end.x - start.x) * 0.4);
  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}

export default function Patchbay({ audio, onAudio }) {
  const board = useRef(null);
  const portElements = useRef(new Map());
  const [positions, setPositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [pointer, setPointer] = useState(null);
  const [error, setError] = useState("");
  const cables = audio.patchbay.cables;
  const selectedPreset = patchPresets.find(preset =>
    preset.source === audio.patchbay.source && preset.cables.length === cables.length &&
    preset.cables.every((cable, index) =>
      cable.from === cables[index].from && cable.to === cables[index].to))?.id || "custom";

  function measurePorts() {
    if (!board.current) return;
    const bounds = board.current.getBoundingClientRect();
    const next = {};
    for (const [id, element] of portElements.current) {
      const rect = element.getBoundingClientRect();
      next[id] = { x: rect.left + rect.width / 2 - bounds.left, y: rect.top + rect.height / 2 - bounds.top };
    }
    setPositions(next);
  }

  useLayoutEffect(() => {
    measurePorts();
    const observer = new ResizeObserver(measurePorts);
    if (board.current) observer.observe(board.current);
    window.addEventListener("resize", measurePorts);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measurePorts);
    };
  }, [cables]);

  function connect(from, to) {
    if (!from || !to) return;
    try {
      const next = validatePatchCables([...cables, { from, to }]);
      onAudio({ ...audio, patchbay: { ...audio.patchbay, cables: next } });
      setError("");
    } catch (exception) {
      setError(exception.message);
    }
    setDragging(null);
    setPointer(null);
  }

  function movePointer(event) {
    if (!dragging || !board.current) return;
    const bounds = board.current.getBoundingClientRect();
    setPointer({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  }

  function removeCable(index) {
    onAudio({ ...audio, patchbay: { ...audio.patchbay, cables: cables.filter((_, i) => i !== index) } });
  }

  function applyPreset(id) {
    const preset = patchPresets.find(item => item.id === id);
    if (!preset) return;
    const { filter, synth, acid, ...settings } = preset.settings;
    onAudio({
      ...audio, ...settings,
      ...(filter ? { filter: { ...audio.filter, ...filter } } : {}),
      ...(synth ? { synth: { ...audio.synth, ...synth,
        lfo: { ...audio.synth.lfo, ...synth.lfo } } } : {}),
      ...(acid ? { acid: { ...audio.acid, ...acid } } : {}),
      patchbay: { ...audio.patchbay, source: preset.source, cables: structuredClone(preset.cables) },
    });
    setError("");
  }

  return <section className="card patchbay-card">
    <div className="card-heading">
      <div><p className="eyebrow">MODULARNI RACK · AUDIO / CV / GATE</p><h2>Patchbay</h2></div>
      <div className="patchbay-controls">
        <label>Patch pattern
          <select aria-label="Patch pattern" value={selectedPreset} onChange={event => applyPreset(event.target.value)}>
            <option value="custom">Ručno patchiranje</option>
            {patchPresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
        </label>
        <label>Izvor
          <select aria-label="Modularni izvor" value={audio.patchbay.source}
            onChange={event => onAudio({ ...audio, patchbay: { ...audio.patchbay, source: event.target.value } })}>
            <option value="vco">VCO · sub · noise</option>
            <option value="molecule">Molekula · atomi i IR</option>
            <option value="both">VCO + molekula</option>
          </select>
        </label>
        <button onClick={() => onAudio({ ...audio, patchbay: { ...audio.patchbay, cables: [] } })}>Ukloni sve kabele</button>
      </div>
    </div>
    <p className="hint">Povucite kabel s izlaznog jacka na kompatibilni ulaz. Možete koristiti VCO, molekulske slojeve ili oba izvora; Gate pokreće ADSR, a Pitch CV upravlja VCO-om. Kliknite kabel na popisu da ga uklonite.</p>
    <div className="patchbay-scroll">
      <div className="patchbay-board" ref={board} onPointerMove={movePointer}>
        <svg className="patch-cables" aria-hidden="true">
          {cables.map((cable, index) => {
            const start = positions[cable.from];
            const end = positions[cable.to];
            if (!start || !end) return null;
            const signal = portById.get(cable.from).type;
            return <path key={`${cable.from}-${cable.to}`} d={cablePath(start, end)}
              stroke={cableColors[signal]} onClick={() => removeCable(index)} />;
          })}
          {dragging && pointer && positions[dragging] && <path className="patch-cable-pending"
            d={cablePath(positions[dragging], pointer)} stroke={cableColors[portById.get(dragging).type]} />}
        </svg>
        <div className="patch-module-grid">
          {modules.map(([name, ids]) => <section className={`patch-module patch-module-${name.toLowerCase()}`} key={name}>
            <h3>{name}</h3>
            {ids.map(id => {
              const port = portById.get(id);
              return <div className={`patch-port-row ${port.direction}`} key={id}>
                {port.direction === "input" && <button className={`patch-jack ${port.type}`}
                  data-port={id} ref={element => element
                    ? portElements.current.set(id, element) : portElements.current.delete(id)}
                  aria-label={`${port.module} ${port.label} input`} title={`${port.label} · ${port.type.toUpperCase()}`}
                  onPointerUp={() => connect(dragging, id)}
                  onClick={() => connect(dragging, id)} />}
                <span>{port.label}</span>
                {port.direction === "output" && <button className={`patch-jack ${port.type}`}
                  data-port={id} ref={element => element
                    ? portElements.current.set(id, element) : portElements.current.delete(id)}
                  aria-label={`${port.module} ${port.label} output`} title={`${port.label} · ${port.type.toUpperCase()}`}
                  aria-pressed={dragging === id} onPointerDown={() => setDragging(id)}
                  onClick={() => setDragging(id)} />}
              </div>;
            })}
          </section>)}
        </div>
      </div>
    </div>
    <div className="patch-cable-list" aria-label="Povezani kabeli">
      {cables.length ? cables.map((cable, index) => <button key={`${cable.from}-${cable.to}`}
        aria-label={`Ukloni kabel ${portById.get(cable.from).module} ${portById.get(cable.from).label} do ${portById.get(cable.to).module} ${portById.get(cable.to).label}`}
        onClick={() => removeCable(index)}>
        <i style={{ background: cableColors[portById.get(cable.from).type] }} />
        {cable.from.split(".").join(" ")} → {cable.to.split(".").join(" ")} <span>×</span>
      </button>) : <span className="muted">Nema spojenih kabela.</span>}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>;
}
