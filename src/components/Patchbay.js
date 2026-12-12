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
const fullWidthModules = new Set(["mixer", "seq", "drums"]);
const doubleWidthModules = new Set(["acid", "vcamixer"]);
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
    if (stored === null) return { rows: [defaultLayout], error: "", needsGrouping: true };
    const saved = JSON.parse(stored);
    const savedRows = Array.isArray(saved) ? [saved] : saved?.rows;
    if (!Array.isArray(savedRows) || savedRows.some(row => !Array.isArray(row)) ||
        savedRows.flat().some(id => typeof id !== "string") ||
        new Set(savedRows.flat()).size !== savedRows.flat().length) {
      throw new Error("Invalid saved rack layout.");
    }
    const rows = savedRows.map(row => row.filter(id => defaultLayout.includes(id))).filter(row => row.length);
    const known = new Set(rows.flat());
    const missing = defaultLayout.filter(id => !known.has(id));
    if (Array.isArray(saved)) return { rows: [[...rows.flat(), ...missing]], error: "", needsGrouping: true };
    if (missing.length) rows.push(missing);
    return { rows: rows.length ? rows : [[]], error: "", needsGrouping: false };
  } catch (exception) {
    return { rows: [defaultLayout], error: `Could not load rack layout: ${exception.message}`,
      needsGrouping: true };
  }
}

function moduleSpan(id, columns) {
  if (fullWidthModules.has(id)) return columns;
  return doubleWidthModules.has(id) ? Math.min(2, columns) : 1;
}

function rackColumnCount(rack) {
  const style = getComputedStyle(rack);
  const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const gap = parseFloat(style.columnGap) || 0;
  const minimumWidth = parseFloat(style.getPropertyValue("--rack-column-min-width")) || 190;
  return Math.max(1, Math.floor((rack.clientWidth - padding + gap) / (minimumWidth + gap)));
}

function splitLayoutRows(order, columns) {
  const rows = [];
  let row = [];
  let used = 0;
  for (const id of order) {
    if (fullWidthModules.has(id)) {
      if (row.length) rows.push(row);
      rows.push([id]);
      row = [];
      used = 0;
      continue;
    }
    const span = moduleSpan(id, columns);
    if (used + span > columns) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push(id);
    used += span;
    if (used === columns) {
      rows.push(row);
      row = [];
      used = 0;
    }
  }
  if (row.length) rows.push(row);
  return rows;
}

function placeLayoutRows(rows, visibleIds, columns) {
  const placements = new Map();
  let gridRow = 1;
  rows.forEach((row, layoutRow) => {
    let column = 1;
    for (const id of row.filter(item => visibleIds.has(item))) {
      const span = moduleSpan(id, columns);
      if (fullWidthModules.has(id)) {
        if (column > 1) gridRow++;
        placements.set(id, { layoutRow, gridRow, column: 1, span });
        gridRow++;
        column = 1;
        continue;
      }
      if (column + span - 1 > columns) {
        gridRow++;
        column = 1;
      }
      placements.set(id, { layoutRow, gridRow, column, span });
      column += span;
      if (column > columns) {
        gridRow++;
        column = 1;
      }
    }
    if (column > 1) gridRow++;
  });
  return placements;
}

function sameIds(left, right) {
  return left.size === right.size && [...left].every(id => right.has(id));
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
  const [rackColumns, setRackColumns] = useState(0);
  const [visibleModules, setVisibleModules] = useState(() => new Set(defaultLayout));
  const [moving, setMoving] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [zoom, setZoom] = useState(100);
  const cables = audio.patchbay.cables;
  const columns = rackColumns || 4;
  const placements = placeLayoutRows(layout.rows, visibleModules, columns);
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

  function measureRack() {
    measurePorts();
    const rack = board.current?.querySelector(".patch-rack-controls");
    if (!rack) return;
    const count = rackColumnCount(rack);
    setRackColumns(previous => previous === count ? previous : count);
    const visible = new Set([...rack.querySelectorAll("[data-rack-id]")].map(element => element.dataset.rackId));
    setVisibleModules(previous => sameIds(previous, visible) ? previous : visible);
  }

  useLayoutEffect(() => {
    // ResizeObserver ponovno mjeri priključke nakon promjene kabela, rasporeda ili CSS zooma.
    measureRack();
    const rack = board.current?.querySelector(".patch-rack-controls");
    const observer = new ResizeObserver(measureRack);
    if (board.current) {
      observer.observe(board.current);
      if (rack) observer.observe(rack);
      board.current.querySelectorAll(".patch-module, .layer-card").forEach(element => observer.observe(element));
    }
    window.addEventListener("resize", measureRack);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureRack);
    };
  }, [audio.mode, cables, layout.rows, zoom, modular]);

  useEffect(() => {
    if (!layout.needsGrouping || !rackColumns) return;
    saveLayout(splitLayoutRows(layout.rows.flat(), rackColumns));
  }, [layout.needsGrouping, rackColumns]);

  function saveLayout(rows) {
    try {
      window.localStorage.setItem(layoutKey, JSON.stringify({ rows }));
      setLayout({ rows, error: "", needsGrouping: false });
    } catch (exception) {
      setLayout({ rows, error: `Could not save rack layout: ${exception.message}`,
        needsGrouping: false });
    }
  }

  function currentColumnCount() {
    const rack = board.current?.querySelector(".patch-rack-controls");
    return rack ? rackColumnCount(rack) : columns;
  }

  function rowFits(row) {
    const availableColumns = currentColumnCount();
    let used = 0;
    for (const id of row.filter(item => visibleModules.has(item))) {
      used += moduleSpan(id, availableColumns);
      if (used > availableColumns) return false;
    }
    return true;
  }

  function insertNewRow(rows, id, beforeId) {
    if (!beforeId) {
      rows.push([id]);
      return;
    }
    const rowIndex = rows.findIndex(row => row.includes(beforeId));
    if (rowIndex < 0) {
      rows.push([id]);
      return;
    }
    const row = rows[rowIndex];
    const itemIndex = row.indexOf(beforeId);
    if (itemIndex === 0) {
      rows.splice(rowIndex, 0, [id]);
      return;
    }
    rows.splice(rowIndex, 1, row.slice(0, itemIndex), [id], row.slice(itemIndex));
  }

  function moveModule(id, destination) {
    if (!layout.rows.some(row => row.includes(id))) return;
    const next = layout.rows.map(row => row.filter(item => item !== id)).filter(row => row.length);
    if (destination.kind === "new-row") {
      insertNewRow(next, id, destination.beforeId);
    } else {
      const rowIndex = next.findIndex(row => row.includes(destination.id));
      if (rowIndex < 0 || destination.id === id) return;
      const row = next[rowIndex];
      const index = row.indexOf(destination.id) + (destination.after ? 1 : 0);
      const candidate = [...row];
      candidate.splice(index, 0, id);
      if (rowFits(candidate)) next[rowIndex] = candidate;
      else next.splice(rowIndex + 1, 0, [id]);
    }
    saveLayout(next);
    const rowNumber = next.findIndex(row => row.includes(id)) + 1;
    setMessage(`Moved ${id} to row ${rowNumber}.`);
  }

  function moduleProps(id) {
    const position = placements.get(id);
    return { "data-rack-id": id, "data-rack-row": position?.layoutRow,
      "data-rack-grid-row": position?.gridRow,
      style: { gridRow: position?.gridRow, gridColumn: position
        ? `${position.column} / span ${position.span}` : undefined },
      "data-rack-drop": dropTarget?.kind === "module" && dropTarget.id === id || undefined,
      "data-rack-drop-side": dropTarget?.kind === "module" && dropTarget.id === id
        ? (dropTarget.after ? "after" : "before") : undefined,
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
      aria-label={`Move ${label} module`} title="Drag to arrange; use arrow keys to reorder and move rows"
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
        const destination = drag.active && dropPositionAtPoint(event.clientX, event.clientY, id);
        if (destination) moveModule(id, destination);
        moduleDrag.current = null;
        setMoving(null);
        setDropTarget(null);
      }}
      onPointerCancel={() => { moduleDrag.current = null; setMoving(null); setDropTarget(null); }}
      onLostPointerCapture={() => { moduleDrag.current = null; setMoving(null); setDropTarget(null); }}
      onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const rowIndex = layout.rows.findIndex(row => row.includes(id));
        if (rowIndex < 0) return;
        const row = layout.rows[rowIndex].filter(item => visibleModules.has(item));
        const itemIndex = row.indexOf(id);
        if (itemIndex < 0) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          const target = row[itemIndex + (event.key === "ArrowRight" ? 1 : -1)];
          if (target) moveModule(id, { kind: "module", id: target, after: event.key === "ArrowRight" });
          return;
        }
        const displayedRows = layout.rows.map((items, index) => ({
          index, items: items.filter(item => visibleModules.has(item)),
        })).filter(group => group.items.length);
        const displayedRowIndex = displayedRows.findIndex(group => group.index === rowIndex);
        const next = displayedRows[displayedRowIndex + (event.key === "ArrowDown" ? 1 : -1)];
        if (!next && event.key === "ArrowUp") return;
        if (!next) {
          moveModule(id, { kind: "new-row" });
          return;
        }
        const targetIndex = Math.min(itemIndex, next.items.length - 1);
        moveModule(id, { kind: "module", id: next.items[targetIndex], after: itemIndex >= next.items.length });
      }}><span aria-hidden="true">⋮⋮</span> Move</button>
    </div>;
  }

  function moduleAtPoint(x, y) {
    const target = document.elementFromPoint(x, y)?.closest("[data-rack-id]");
    return target && board.current?.contains(target) ? target : null;
  }

  function dropPositionAtPoint(x, y, movingId) {
    const hit = moduleAtPoint(x, y);
    if (hit?.dataset.rackId === movingId) return null;
    const candidates = [...(board.current?.querySelectorAll("[data-rack-id]") || [])]
      .filter(candidate => candidate.dataset.rackId !== movingId);
    const rows = new Map();
    for (const candidate of candidates) {
      const visualRow = Number(candidate.dataset.rackGridRow);
      const bounds = candidate.getBoundingClientRect();
      const row = rows.get(visualRow) || {
        top: bounds.top, bottom: bounds.bottom, left: bounds.left, first: candidate,
      };
      row.top = Math.min(row.top, bounds.top);
      row.bottom = Math.max(row.bottom, bounds.bottom);
      if (bounds.left < row.left) {
        row.left = bounds.left;
        row.first = candidate;
      }
      rows.set(visualRow, row);
    }
    const displayedRows = [...rows.values()].sort((left, right) => left.top - right.top);
    const boardBounds = board.current.getBoundingClientRect();
    const scale = boardBounds.width / board.current.offsetWidth;
    const makeNewRow = (before, top) => ({ kind: "new-row", beforeId: before?.dataset.rackId,
      top: (top - boardBounds.top) / scale });
    if (displayedRows.length) {
      if (y < displayedRows[0].top) return makeNewRow(displayedRows[0].first, displayedRows[0].top - 14);
      for (let index = 0; index < displayedRows.length - 1; index++) {
        if (y > displayedRows[index].bottom && y < displayedRows[index + 1].top) {
          const top = (displayedRows[index].bottom + displayedRows[index + 1].top) / 2;
          return makeNewRow(displayedRows[index + 1].first, top);
        }
      }
      if (y > displayedRows.at(-1).bottom) return makeNewRow(null, displayedRows.at(-1).bottom + 14);
    }
    if (hit) return moduleDropTarget(hit, x);
    let target = null;
    let nearestDistance = 24 ** 2;
    for (const candidate of candidates) {
      const rect = candidate.getBoundingClientRect();
      const dx = Math.max(rect.left - x, 0, x - rect.right);
      const dy = Math.max(rect.top - y, 0, y - rect.bottom);
      const distance = dx ** 2 + dy ** 2;
      if (distance < nearestDistance) {
        target = candidate;
        nearestDistance = distance;
      }
    }
    return target ? moduleDropTarget(target, x) : null;
  }

  function moduleDropTarget(target, x) {
    const targetId = target.dataset.rackId;
    const rect = target.getBoundingClientRect();
    const midpoint = rect.left + rect.width / 2;
    const after = x > midpoint ||
      (x === midpoint && layout.rows.flat().indexOf(moduleDrag.current?.id) <
        layout.rows.flat().indexOf(targetId));
    return { kind: "module", id: targetId, after };
  }

  function updateDropTarget(x, y) {
    const next = dropPositionAtPoint(x, y, moduleDrag.current?.id);
    setDropTarget(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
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
        <button onClick={() => { saveLayout(splitLayoutRows(defaultLayout, columns)); setMessage("Rack layout reset."); }}>Reset layout</button>
        {modular && <>
        <button onClick={savePattern}>Save cable pattern</button>
        <button onClick={loadPattern}>Load cable pattern</button>
        </>}
      </div>
    </div>
    <p className="hint">Drag a module by its Move handle to place it in a row; drop in a row gap or below the rack to create a row. Full rows wrap automatically.{modular && " Drag an output to a compatible input, or click the output then the input. Click a cable to remove it. Patterns change cables only."}</p>
    <div className="patchbay-scroll">
      <div className="patchbay-board" ref={board} style={{ zoom: `${zoom}%`,
        paddingBottom: dropTarget?.kind === "new-row" ? 36 : undefined }} onPointerMove={movePointer}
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
        {dropTarget?.kind === "new-row" && <div className="rack-row-drop-indicator"
          style={{ top: dropTarget.top }} aria-hidden="true">New row</div>}
      </div>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {layout.error && <p className="field-error" role="alert">{layout.error}</p>}
    {message && <p className="hint" role="status">{message}</p>}
  </section>;
}
