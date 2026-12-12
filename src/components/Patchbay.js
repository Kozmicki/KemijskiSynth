import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { patchPorts, patchPresets, randomPatchCables, validatePatchCables, validatePatchPattern } from "../audio/patchbay.js";
import { randomizeKnobs } from "../audio/randomizeKnobs.js";
import MixEngine from "./MixEngine.js";

const portById = new Map(patchPorts.map(port => [port.id, port]));
const cableKey = cables => cables.map(cable => `${cable.from}>${cable.to}`).sort().join("|");
const uniquePresets = patchPresets.filter((preset, index) =>
  patchPresets.findIndex(other => cableKey(other.cables) === cableKey(preset.cables)) === index);
const layoutKey = "chem-music-studio-rack-layout";
const defaultLayout = ["atoms", "peaks", "background", "vcf-envelope", "adsr", "vco", "vco2", "sub",
  "noise", "lfo", "lfo2", "lfo3", "vcf", "vcf2", "vcf3", "vca", "vca2", "vca3", "vcamixer",
  "eq", "distortion", "chorus", "phaser", "delay", "reverb", "gate", "output", "tempo", "acid",
  "molecule", "mixer", "seq", "drums"];
const moduleCategories = {
  "vcf-envelope": "FILTER MODULATION", adsr: "AMPLIFIER ENVELOPE",
  vco: "OSCILLATOR", vco2: "OSCILLATOR", sub: "OSCILLATOR", noise: "SOUND SOURCE",
  lfo: "MODULATION", lfo2: "MODULATION", lfo3: "MODULATION",
  vcf: "FILTER", vcf2: "FILTER", vcf3: "FILTER",
  vca: "AMPLIFIER", vca2: "AMPLIFIER", vca3: "AMPLIFIER", vcamixer: "AUDIO MIXING",
  eq: "EQUALIZER", distortion: "EFFECT", chorus: "EFFECT", phaser: "EFFECT",
  delay: "EFFECT", reverb: "EFFECT", gate: "EFFECT", output: "MASTER OUTPUT",
  tempo: "MASTER CLOCK", acid: "FILTER MODULATION", molecule: "AUDIO SOURCE",
  mixer: "AUDIO MIXING", seq: "MONOPHONIC STEP SEQUENCER", drums: "RHYTHM",
};
const moduleDescriptions = {
  atoms: "Controls the atomic audio layer, including its volume, pan and solo.",
  peaks: "Controls the IR peaks audio layer, including its volume, pan and solo.",
  background: "Controls the IR background audio layer, including its volume, pan and solo.",
  "vcf-envelope": "The VCF envelope shapes cutoff for each note. Enable the filter to hear modulation.",
  adsr: "The envelope starts with each layer. Stop and pause quickly silence all voices; release is used when exporting WAV.",
  vco: "VCO controls transposition, tuning, waveform and level.",
  vco2: "A second oscillator with its own waveform, tuning and level.",
  sub: "Controls the sub-oscillator level.",
  noise: "Controls the noise level and color.",
  lfo: "LFO modulates pitch or filter cutoff. In modular mode, the CV cable determines its target.",
  lfo2: "An additional LFO with its own waveform, rate and depth.",
  lfo3: "An additional LFO with its own waveform, rate and depth.",
  vcf: "Digital cascaded filter; 24 dB/oct approximates a ladder response, not an analog replica.",
  vcf2: "An additional filter with selectable type, cutoff, resonance and slope.",
  vcf3: "An additional filter with selectable type, cutoff, resonance and slope.",
  vca: "Connect ADSR and LFO CV to VCA jacks in the modular patchbay.",
  vca2: "A single-channel amplifier with level and CV controls.",
  vca3: "A single-channel amplifier with level and CV controls.",
  vcamixer: "Mixes four audio inputs with independent level and CV controls.",
  eq: "Shapes the low, mid and high frequency bands and their crossovers.",
  distortion: "Controls distortion drive and mix.",
  chorus: "Controls chorus rate, depth and mix.",
  phaser: "Controls phaser rate and mix.",
  delay: "Controls delay time, feedback and mix; time can be synced to BPM.",
  reverb: "Controls room size and reverb mix.",
  gate: "Gate is rhythmic volume modulation. Changes apply live and are included in WAV export.",
  output: "Controls the master rack output level.",
  tempo: "Sets the master tempo. At 0 BPM, sequencer and melody steps stop.",
  acid: "Envelope, accent and slide trigger with each melody note; enable the filter. The acid preset sets a resonant low-pass, sawtooth and distortion.",
  molecule: "Supplies the combined audio output of the molecular layers.",
  mixer: "Patch audio to a channel input. Legacy mixer input routes sources to channels 1–8.",
  seq: "Choose a pattern or toggle steps and edit their note, accent and slide. The pattern repeats in sync with BPM.",
  drums: "Connect DRUMS audio to OUTPUT. Gate outputs can trigger ADSR. Drum playback follows the master tempo.",
};

function loadLayout() {
  try {
    const stored = window.localStorage.getItem(layoutKey);
    if (stored === null) return { order: defaultLayout, error: "" };
    const saved = JSON.parse(stored);
    if (!Array.isArray(saved) || saved.some(id => typeof id !== "string") ||
        new Set(saved).size !== saved.length) throw new Error("Invalid saved rack layout.");
    const known = saved.filter(id => defaultLayout.includes(id));
    return { order: [...known, ...defaultLayout.filter(id => !known.includes(id))], error: "" };
  } catch (exception) {
    return { order: defaultLayout, error: `Could not load rack layout: ${exception.message}` };
  }
}

function cablePath(start, end) {
  const bend = Math.max(38, Math.abs(end.x - start.x) * 0.4);
  return `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
}

// Patchbay povezuje priključke, mjeri njihove pozicije i trajno sprema raspored modula.
export default function Patchbay({ audio, onAudio, spectrum, counts, renderControls }) {
  const modular = audio.mode === "modular";
  const board = useRef(null);
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const portElements = useRef(new Map());
  const moduleDrag = useRef(null);
  const [positions, setPositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [pointer, setPointer] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [layout, setLayout] = useState(loadLayout);
  const [moving, setMoving] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [zoom, setZoom] = useState(100);
  const cables = audio.patchbay.cables;
  const selectedPreset = uniquePresets.find(preset => cableKey(preset.cables) === cableKey(cables))?.id || "custom";

  function measurePorts() {
    if (!board.current) return;
    const bounds = board.current.getBoundingClientRect();
    const scale = bounds.width / board.current.offsetWidth;
    const next = {};
    for (const [id, element] of portElements.current) {
      const rect = element.getBoundingClientRect();
      next[id] = { x: (rect.left + rect.width / 2 - bounds.left) / scale,
        y: (rect.top + rect.height / 2 - bounds.top) / scale };
    }
    setPositions(next);
  }

  useLayoutEffect(() => {
    // ResizeObserver ponovno mjeri priključke nakon promjene kabela, rasporeda ili CSS zooma.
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
  }, [cables, layout.order, zoom, modular]);

  function saveLayout(order) {
    try {
      window.localStorage.setItem(layoutKey, JSON.stringify(order));
      setLayout({ order, error: "" });
    } catch (exception) {
      setLayout({ order, error: `Could not save rack layout: ${exception.message}` });
    }
  }

  function moveModule(id, target, after = false) {
    if (id === target || !layout.order.includes(id) || !layout.order.includes(target)) return;
    const next = layout.order.filter(item => item !== id);
    next.splice(next.indexOf(target) + (after ? 1 : 0), 0, id);
    saveLayout(next);
    setMessage(`Moved ${id} ${after ? "after" : "before"} ${target}.`);
  }

  function moduleProps(id) {
    return { "data-rack-id": id, style: { order: layout.order.indexOf(id) },
      "data-rack-drop": dropTarget?.id === id || undefined,
      "data-rack-drop-side": dropTarget?.id === id ? (dropTarget.after ? "after" : "before") : undefined,
      "data-rack-moving": moving === id || undefined };
  }

  function renderHandle(id, label, category = moduleCategories[id], title = label) {
    return <div className="rack-module-header">
      <div className="rack-module-title"><p className="eyebrow">{category}</p><h2>{title}</h2></div>
      <div className="rack-info">
        <button type="button" className="rack-info-button" aria-label={`${label} module info`}
          aria-describedby={`rack-info-${id}`}>i</button>
        <div className="rack-info-tooltip" id={`rack-info-${id}`} role="tooltip">{moduleDescriptions[id]}</div>
      </div>
      <button type="button" className="rack-drag-handle"
      aria-label={`Move ${label} module`} title="Drag to move; use arrow keys to reorder"
      onPointerDown={event => {
        if (event.button !== 0) return;
        moduleDrag.current = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
          x: event.clientX, y: event.clientY, active: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const drag = moduleDrag.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (!drag.active && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 5) {
          drag.active = true;
          setMoving(id);
        }
        if (drag.active) updateDropTarget(drag.x, drag.y);
      }}
      onPointerUp={event => {
        const drag = moduleDrag.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const position = drag.active && dropPositionAtPoint(event.clientX, event.clientY, id);
        if (position) moveModule(id, position.id, position.after);
        moduleDrag.current = null;
        setMoving(null);
        setDropTarget(null);
      }}
      onPointerCancel={() => { moduleDrag.current = null; setMoving(null); setDropTarget(null); }}
      onLostPointerCapture={() => { moduleDrag.current = null; setMoving(null); setDropTarget(null); }}
      onKeyDown={event => {
        const direction = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 :
          ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : 0;
        if (!direction) return;
        event.preventDefault();
        const visible = new Set([...board.current.querySelectorAll("[data-rack-id]")].map(node => node.dataset.rackId));
        const displayed = layout.order.filter(item => visible.has(item));
        const target = displayed[displayed.indexOf(id) + direction];
        if (target) moveModule(id, target, direction > 0);
      }}><span aria-hidden="true">⋮⋮</span> Move</button>
    </div>;
  }

  function moduleAtPoint(x, y) {
    const target = document.elementFromPoint(x, y)?.closest("[data-rack-id]");
    return target && board.current?.contains(target) ? target : null;
  }

  function dropPositionAtPoint(x, y, movingId) {
    let target = moduleAtPoint(x, y);
    if (target?.dataset.rackId === movingId) target = null;
    if (!target) {
      let nearestDistance = 24 ** 2;
      for (const candidate of board.current?.querySelectorAll("[data-rack-id]") || []) {
        if (candidate.dataset.rackId === movingId) continue;
        const rect = candidate.getBoundingClientRect();
        const dx = Math.max(rect.left - x, 0, x - rect.right);
        const dy = Math.max(rect.top - y, 0, y - rect.bottom);
        const distance = dx ** 2 + dy ** 2;
        if (distance < nearestDistance) {
          target = candidate;
          nearestDistance = distance;
        }
      }
    }
    if (!target) return null;
    const targetId = target.dataset.rackId;
    const rect = target.getBoundingClientRect();
    const midpoint = rect.left + rect.width / 2;
    const after = x > midpoint ||
      (x === midpoint && layout.order.indexOf(movingId) < layout.order.indexOf(targetId));
    return { id: targetId, after };
  }

  function updateDropTarget(x, y) {
    setDropTarget(dropPositionAtPoint(x, y, moduleDrag.current?.id));
  }

  useEffect(() => {
    if (!moving) return;
    let frame;
    const scroll = () => {
      const drag = moduleDrag.current;
      if (!drag) return;
      const workspace = board.current?.closest(".workspace");
      if (workspace) {
        const bounds = workspace.getBoundingClientRect();
        if (drag.y < bounds.top + 60) workspace.scrollBy(0, -12);
        else if (drag.y > bounds.bottom - 60) workspace.scrollBy(0, 12);
      }
      const rack = board.current?.parentElement;
      if (rack) {
        const bounds = rack.getBoundingClientRect();
        if (drag.x < bounds.left + 40) rack.scrollBy(-12, 0);
        else if (drag.x > bounds.right - 40) rack.scrollBy(12, 0);
      }
      updateDropTarget(drag.x, drag.y);
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [moving]);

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
    const scale = bounds.width / board.current.offsetWidth;
    setPointer({ x: (event.clientX - bounds.left) / scale, y: (event.clientY - bounds.top) / scale });
  }

  function removeCable(index) {
    onAudio({ ...audio, patchbay: { ...audio.patchbay, cables: cables.filter((_, i) => i !== index) } });
  }

  function disconnectCableAtPointer(event) {
    if (event.target instanceof Element && event.target.closest("button, input, select, label")) return;
    const paths = board.current?.querySelectorAll(".patch-cable-hit") || [];
    let nearest = null;
    let nearestDistance = 64;
    for (const path of paths) {
      const matrix = path.getScreenCTM();
      if (!matrix) continue;
      const length = path.getTotalLength();
      const steps = Math.max(24, Math.ceil(length / 8));
      for (let step = 0; step <= steps; step++) {
        const point = path.getPointAtLength(length * step / steps).matrixTransform(matrix);
        const distance = (point.x - event.clientX) ** 2 + (point.y - event.clientY) ** 2;
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = Number(path.dataset.cableIndex);
        }
      }
    }
    if (nearest !== null) {
      event.preventDefault();
      event.stopPropagation();
      removeCable(nearest);
    }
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
      <div><p className="eyebrow">{modular ? "MODULAR RACK · AUDIO / CV / GATE" : "SOUND MODULES"}</p><h2>{modular ? "Patchbay" : "Module rack"}</h2></div>
      <div className="patchbay-controls">
        {modular && <>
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
        <button onClick={() => setCables(randomPatchCables(audio.patchbay.source))}>Randomize cables</button>
        <button onClick={() => onAudio(randomizeKnobs(audio))}>Randomize knobs</button>
        </>}
        <button aria-label="Zoom out modules" disabled={zoom <= 70} onClick={() => setZoom(value => value - 10)}>−</button>
        <span aria-live="polite">{zoom}%</span>
        <button aria-label="Zoom in modules" disabled={zoom >= 130} onClick={() => setZoom(value => value + 10)}>+</button>
        <button onClick={() => { saveLayout(defaultLayout); setMessage("Rack layout reset."); }}>Reset layout</button>
        {modular && <>
        <button onClick={savePattern}>Save cable pattern</button>
        <button onClick={loadPattern}>Load cable pattern</button>
        </>}
      </div>
    </div>
    <p className="hint">Drag a module by its Move handle to rearrange the rack.{modular && " Drag an output to a compatible input, or click the output then the input. Click a cable to remove it. Patterns change cables only."}</p>
    <div className="patchbay-scroll">
      <div className="patchbay-board" ref={board} style={{ zoom: `${zoom}%` }} onPointerMove={movePointer}
        onPointerDownCapture={disconnectCableAtPointer} onScrollCapture={measurePorts}>
        {modular && [false, true].map(overlay => <svg className={`patch-cables${overlay ? " patch-cables-overlay" : ""}`}
          aria-hidden={!overlay} key={String(overlay)}>
          {cables.map((cable, index) => {
            const start = positions[cable.from];
            const end = positions[cable.to];
            if (!start || !end) return null;
            const signal = portById.get(cable.from).type;
            const label = `Disconnect ${portById.get(cable.from).module} ${portById.get(cable.from).label} to ${portById.get(cable.to).module} ${portById.get(cable.to).label}`;
            return <g key={`${cable.from}-${cable.to}`}>
              <path className={`patch-wire patch-cable-${signal}`} d={cablePath(start, end)} />
              {overlay && <path className={`patch-cable-hit patch-cable-${signal}`} data-cable-index={index} data-from={cable.from} data-to={cable.to} d={cablePath(start, end)} pathLength="1"
                role="button" tabIndex={0} aria-label={label} onClick={() => removeCable(index)}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); removeCable(index); }
                }} />}
            </g>;
          })}
          {dragging && pointer && positions[dragging] && <path
            className={`patch-cable-pending patch-cable-${portById.get(dragging).type}`}
            d={cablePath(positions[dragging], pointer)} />}
        </svg>)}
        <div className="patch-rack-controls">
          <MixEngine audio={audio} onAudio={onAudio} spectrum={spectrum} counts={counts}
            renderJack={modular ? renderJack : null} moduleProps={moduleProps} renderHandle={renderHandle} />
          {renderControls(modular ? renderJack : null, moduleProps, renderHandle)}
        </div>
      </div>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {layout.error && <p className="field-error" role="alert">{layout.error}</p>}
    {message && <p className="hint" role="status">{message}</p>}
  </section>;
}
