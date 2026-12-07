import { useLayoutEffect, useRef, useState } from "react";
import { patchPorts, patchPresets, randomPatchCables, validatePatchCables, validatePatchPattern } from "../audio/patchbay.js";
import MixEngine from "./MixEngine.js";

const modules = [
  ["MOLECULE", ["molecule.out"]],
  ["MIXER", ["mixer.in", "mixer.out"]],
];

const portById = new Map(patchPorts.map(port => [port.id, port]));
const cableColors = { audio: "#83a9ff", cv: "#e5b86b", gate: "#d99bff" };
const cableKey = cables => cables.map(cable => `${cable.from}>${cable.to}`).sort().join("|");
const uniquePresets = patchPresets.filter((preset, index) =>
  patchPresets.findIndex(other => cableKey(other.cables) === cableKey(preset.cables)) === index);

function cablePath(start, end) {
  const bend = Math.max(38, Math.abs(end.x - start.x) * 0.4);
  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}

export default function Patchbay({ audio, onAudio, spectrum, counts, renderControls }) {
  const board = useRef(null);
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const portElements = useRef(new Map());
  const [positions, setPositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [pointer, setPointer] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const cables = audio.patchbay.cables;
  const selectedPreset = uniquePresets.find(preset => cableKey(preset.cables) === cableKey(cables))?.id || "custom";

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
    if (board.current) {
      observer.observe(board.current);
      board.current.querySelectorAll(".patch-module, .layer-card").forEach(element => observer.observe(element));
    }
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
    setCables(structuredClone(preset.cables));
  }

  function setCables(next) {
    const current = audioRef.current;
    onAudio({ ...current, patchbay: { ...current.patchbay, cables: validatePatchCables(next) } });
    setError("");
    setMessage("");
  }

  async function savePattern() {
    try {
      if (await window.kemijski.savePatchPattern(cables)) {
        setError("");
        setMessage("Cable pattern saved.");
      } else {
        setError("");
        setMessage("Cable pattern save canceled.");
      }
    } catch (exception) { setMessage(""); setError(exception.message); }
  }

  async function loadPattern() {
    try {
      const pattern = await window.kemijski.openPatchPattern();
      if (!pattern) {
        setError("");
        setMessage("Cable pattern load canceled.");
        return;
      }
      setCables(validatePatchPattern(pattern).cables);
      setMessage("Cable pattern loaded.");
    } catch (exception) { setMessage(""); setError(exception.message); }
  }

  function renderJack(id) {
    const port = portById.get(id);
    return <div className={`patch-port-row ${port.direction}`} key={id}>
      {port.direction === "input" && <button className={`patch-jack ${port.type}`}
        data-port={id} ref={element => element
          ? portElements.current.set(id, element) : portElements.current.delete(id)}
        aria-label={`${port.module} ${port.label} input`} title={`${port.label} · ${port.type.toUpperCase()}`}
        onPointerUp={() => connect(dragging, id)}
        onClick={() => connect(dragging, id)} />}
      <span>{port.label} <small>{port.direction === "input" ? "IN" : "OUT"}</small></span>
      {port.direction === "output" && <button className={`patch-jack ${port.type}`}
        data-port={id} ref={element => element
          ? portElements.current.set(id, element) : portElements.current.delete(id)}
        aria-label={`${port.module} ${port.label} output`} title={`${port.label} · ${port.type.toUpperCase()}`}
        aria-pressed={dragging === id} onPointerDown={() => setDragging(id)}
        onClick={() => setDragging(id)} />}
    </div>;
  }

  return <section className="card patchbay-card">
    <div className="card-heading">
      <div><p className="eyebrow">MODULAR RACK · AUDIO / CV / GATE</p><h2>Patchbay</h2></div>
      <div className="patchbay-controls">
        <label>Patch pattern
          <select aria-label="Patch pattern" value={selectedPreset} onChange={event => applyPreset(event.target.value)}>
            <option value="custom">Custom patch</option>
            {uniquePresets.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
        </label>
        <label>Source
          <select aria-label="Modular source" value={audio.patchbay.source}
            onChange={event => onAudio({ ...audio, patchbay: { ...audio.patchbay, source: event.target.value } })}>
            <option value="vco">VCO · sub · noise</option>
            <option value="molecule">Molecule · atoms and IR</option>
            <option value="both">VCO + molecule</option>
          </select>
        </label>
        <button onClick={() => onAudio({ ...audio, patchbay: { ...audio.patchbay, cables: [] } })}>Remove all cables</button>
        <button onClick={() => setCables(randomPatchCables(audio.patchbay.source))}>Randomize cables</button>
        <button onClick={savePattern}>Save cable pattern</button>
        <button onClick={loadPattern}>Load cable pattern</button>
      </div>
    </div>
    <p className="hint">Jacks and controls are on their respective modules. Drag an output to a compatible input, or click the output then the input. Click a listed cable to remove it. Patterns change cables only: select the appropriate source and enable any required modules yourself.</p>
    <div className="patchbay-scroll">
      <div className="patchbay-board" ref={board} onPointerMove={movePointer}>
        {[false, true].map(overlay => <svg className={`patch-cables${overlay ? " patch-cables-overlay" : ""}`}
          aria-hidden="true" key={String(overlay)}>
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
        </svg>)}
        <MixEngine audio={audio} onAudio={onAudio} spectrum={spectrum} counts={counts} renderJack={renderJack} />
        <div className="patch-module-grid">
          {modules.map(([name, ids]) => <section className={`patch-module patch-module-${name.toLowerCase()}`} key={name}>
            <h3>{name}</h3>
            {ids.map(renderJack)}
          </section>)}
        </div>
        <div className="patch-rack-controls">{renderControls(renderJack)}</div>
      </div>
    </div>
    <div className="patch-cable-list" aria-label="Connected cables">
      {cables.length ? cables.map((cable, index) => <button key={`${cable.from}-${cable.to}`}
        aria-label={`Remove cable ${portById.get(cable.from).module} ${portById.get(cable.from).label} to ${portById.get(cable.to).module} ${portById.get(cable.to).label}`}
        onClick={() => removeCable(index)}>
        <i style={{ background: cableColors[portById.get(cable.from).type] }} />
        {cable.from.split(".").join(" ")} → {cable.to.split(".").join(" ")} <span>×</span>
      </button>) : <span className="muted">No cables connected.</span>}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {message && <p className="hint" role="status">{message}</p>}
  </section>;
}
