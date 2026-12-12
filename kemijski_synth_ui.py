#!/usr/bin/env python3
"""Open a local browser UI for selecting atoms and NIST molecules to sonify."""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import threading
from urllib.parse import quote
import webbrowser

import kemijski_synth as synth
from download_spectra import SPECTRA_DIR, validate_jcamp
from sonification import BASE_BPM


# Lokalno sučelje koristi zajedničku Python jezgru za generiranje WAV-a iz atoma ili IR spektra.
ROOT = Path(__file__).resolve().parent
AUDIO_DIR = ROOT / "generated_audio"

PERIODS = (
    ("H", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "He"),
    ("Li", "Be", "", "", "", "", "", "", "", "", "", "", "B", "C", "N", "O", "F", "Ne"),
    ("Na", "Mg", "", "", "", "", "", "", "", "", "", "", "Al", "Si", "P", "S", "Cl", "Ar"),
    ("K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr"),
    ("Rb", "Sr", "Y", "Zr", "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn", "Sb", "Te", "I", "Xe"),
    ("Cs", "Ba", "La", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg", "Tl", "Pb", "Bi", "Po", "At", "Rn"),
    ("Fr", "Ra", "Ac", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds", "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og"),
)
LANTHANIDES = ("Ce", "Pr", "Nd", "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu")
ACTINIDES = ("Th", "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm", "Md", "No", "Lr")

PAGE = """<!doctype html>
<html lang="hr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kemijski Synth</title>
<style>
:root { color-scheme: light; font-family: system-ui, sans-serif; }
body { max-width: 1080px; margin: 24px auto; padding: 0 16px; color: #172033; }
h1 { margin-bottom: 4px; }
p { color: #536078; }
nav { display: flex; gap: 8px; margin: 20px 0; }
button, select { font: inherit; }
button { cursor: pointer; }
.tab, .play { border: 0; border-radius: 6px; padding: 10px 14px; background: #e8edf5; }
.tab.active, .play { color: white; background: #2457a7; }
.periodic { display: grid; grid-template-columns: repeat(18, minmax(36px, 1fr)); gap: 4px; }
.element { min-height: 48px; border: 1px solid #d5dce7; border-radius: 5px; background: white; }
.element span, .element small { display: block; }
.element small { color: #64748b; font-size: 10px; }
.element.selected { background: #cfe2ff; border-color: #2457a7; }
.element.involved { background: #ffe28a; border-color: #a66a00; box-shadow: 0 0 0 2px #f4bd46; }
.visual-periodic { margin-top: 16px; }
.visual-periodic .element { pointer-events: none; }
.f-label { grid-column: 1 / 4; align-self: center; color: #536078; }
.f-block { display: grid; grid-template-columns: repeat(14, minmax(36px, 1fr)); gap: 4px; margin-top: 6px; }
.panel { overflow-x: auto; }
.molecule-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
select { min-width: 280px; padding: 8px; }
.status { min-height: 24px; margin: 18px 0 8px; }
audio { width: min(100%, 520px); }
[hidden] { display: none !important; }
@media (max-width: 700px) {
  .periodic { grid-template-columns: repeat(18, 38px); }
  .panel { padding-bottom: 8px; }
}
</style>
</head>
<body>
<h1>Kemijski Synth</h1>
<p>Odaberite elemente u periodnom sustavu ili molekulu s dostupnim IR spektrom.
WAV se generira lokalno iz atomskih tonova i/ili NIST JCAMP-DX podataka.</p>
<nav>
  <button class="tab active" id="elements-tab">Periodni sustav</button>
  <button class="tab" id="molecules-tab">NIST molekule</button>
</nav>
<section class="panel" id="elements-panel">
  <p>Kliknite jedan ili više elemenata za uključivanje ili isključivanje.</p>
  <div class="periodic" id="periodic"></div>
  <div class="f-block" id="lanthanides"></div>
  <div class="f-block" id="actinides"></div>
  <p id="selected-elements">Odabrani atomi: ništa</p>
  <button class="play" id="play-elements">Generiraj WAV i pokreni</button>
</section>
<section class="panel" id="molecules-panel" hidden>
  <p>Popis sadrži samo valjane IR spektre pronađene u NIST Chemistry WebBooku.</p>
  <p>„Vjerno spektru” pušta IR vrhove istodobno. „Melodija” iste vrhove svira redom,
  uz pentatonsko ugađanje; to je glazbena obrada, ne dodatno mjerenje.</p>
  <div class="molecule-row">
    <select id="molecule"></select>
    <select id="mode">
      <option value="faithful">Vjerno spektru</option>
      <option value="melody">Melodija</option>
    </select>
    <button class="play" id="play-molecule">Generiraj WAV i pokreni</button>
  </div>
  <div class="molecule-row" id="tempo-control" hidden>
    <label for="bpm">Brzina melodije: <output id="bpm-value">112 BPM</output></label>
    <input id="bpm" type="range" min="0" max="300" step="1" value="112">
    <span>Tempo se mijenja uživo; 0 BPM pauzira.</span>
  </div>
  <fieldset id="fx-control" hidden>
    <legend>Psytrance efekti — uključite ili isključite uživo</legend>
    <label><input type="checkbox" data-fx="delay"> Tempo delay</label>
    <label><input type="checkbox" data-fx="reverb"> Reverb</label>
    <label><input type="checkbox" data-fx="filter"> Filter sweep</label>
    <label><input type="checkbox" data-fx="phaser"> Phaser</label>
    <label><input type="checkbox" data-fx="distortion"> Distortion</label>
    <label><input type="checkbox" data-fx="gate"> Trance gate</label>
  </fieldset>
  <div id="melody-visualization" hidden>
    <h3>Što se čuje</h3>
    <p id="active-tone">Pokrenite melodiju za prikaz aktivnog tona.</p>
    <p>Žuto označeni elementi sudjeluju u ovoj približnoj dodjeli. IR vrh je vibracija
    molekule; spektar ne određuje jedan izolirani atom. Dodjela veze je okvirna.</p>
    <div class="visual-periodic periodic" id="melody-periodic"></div>
    <div class="visual-periodic f-block" id="melody-lanthanides"></div>
    <div class="visual-periodic f-block" id="melody-actinides"></div>
  </div>
</section>
<p class="status" id="status">Učitavam katalog...</p>
<audio id="audio" controls></audio>
<script>
const selected = new Set();
const status = document.getElementById("status");
const player = document.getElementById("audio");
let catalog;
let melodyInfo = null;
let visualFrame = null;
let baseBpm = 112;
let pausedForZeroBpm = false;
let audioContext = null;
let mediaSource = null;
const fxUnits = {};

function makeElement(symbol, row, column, visual = false) {
  const entry = catalog.elements.find(item => item.symbol === symbol);
  const element = document.createElement(visual ? "div" : "button");
  element.className = "element";
  element.style.gridRow = row;
  element.style.gridColumn = column;
  element.dataset.symbol = symbol;
  element.innerHTML = `<span>${symbol}</span><small>${entry.atomic_number}</small>`;
  element.title = `${symbol} — atomski broj ${entry.atomic_number}`;
  if (!visual) element.addEventListener("click", () => {
    if (selected.has(symbol)) {
      selected.delete(symbol);
      element.classList.remove("selected");
    } else {
      selected.add(symbol);
      element.classList.add("selected");
    }
    const ordered = [...selected].sort((a, b) =>
      catalog.atomic_numbers[a] - catalog.atomic_numbers[b]);
    document.getElementById("selected-elements").textContent =
      `Odabrani atomi: ${ordered.length ? ordered.join(", ") : "ništa"}`;
  });
  return element;
}

function renderTable(prefix = "") {
  catalog.periods.forEach((period, row) => period.forEach((symbol, column) => {
    if (symbol) document.getElementById(`${prefix}periodic`).append(
      makeElement(symbol, row + 1, column + 1, Boolean(prefix)));
  }));
  for (const [id, label, symbols, row] of [
    ["lanthanides", "Lantanidi", catalog.lanthanides, 1],
    ["actinides", "Aktinidi", catalog.actinides, 1]
  ]) {
    const container = document.getElementById(`${prefix}${id}`);
    const title = document.createElement("span");
    title.className = "f-label";
    title.textContent = label;
    container.append(title);
    symbols.forEach((symbol, index) =>
      container.append(makeElement(symbol, row, index + 4, Boolean(prefix))));
  }
}

function highlightElements(symbols) {
  const active = new Set(symbols);
  document.querySelectorAll(".element[data-symbol]").forEach(element => {
    element.classList.toggle("involved", active.has(element.dataset.symbol));
  });
}

function updateMelodyDisplay() {
  if (!melodyInfo) return;
  if (melodyInfo.mode !== "melody") {
    document.getElementById("active-tone").textContent =
      "Vjerni način: svi IR vrhovi sviraju istodobno; prikazani su atomi molekule.";
    highlightElements(melodyInfo.atoms);
    return;
  }
  const event = melodyInfo.events.find(item =>
    player.currentTime >= item.start &&
    player.currentTime < item.start + item.duration);
  if (!event) {
    document.getElementById("active-tone").textContent =
      "Pauza između tonova; prikazani su atomi molekule.";
    highlightElements(melodyInfo.atoms);
    return;
  }
  document.getElementById("active-tone").textContent =
    `Ton ${event.note} — IR vrh ${event.wavenumber} cm⁻¹, intenzitet ${event.intensity}; ` +
    `${event.assignment}; elementi: ${event.elements.join(", ")}.`;
  highlightElements(event.elements);
}

function animateMelody() {
  if (visualFrame !== null) return;
  const update = () => {
    visualFrame = null;
    if (player.paused || player.ended || !melodyInfo) return;
    updateMelodyDisplay();
    visualFrame = requestAnimationFrame(update);
  };
  visualFrame = requestAnimationFrame(update);
}

player.addEventListener("play", animateMelody);
player.addEventListener("pause", updateMelodyDisplay);
player.addEventListener("ended", () => {
  if (!melodyInfo) return;
  document.getElementById("active-tone").textContent =
    melodyInfo.mode === "melody" ? "Melodija je završila." : "Reprodukcija je završila.";
  highlightElements(melodyInfo.atoms);
});

const modeSelector = document.getElementById("mode");
const bpmSlider = document.getElementById("bpm");
const bpmValue = document.getElementById("bpm-value");
const tempoControl = document.getElementById("tempo-control");
const fxControl = document.getElementById("fx-control");

function updateModeControls() {
  const isMelody = modeSelector.value === "melody" ||
    (melodyInfo && melodyInfo.mode === "melody");
  tempoControl.hidden = !isMelody;
  fxControl.hidden = !isMelody;
}

modeSelector.addEventListener("change", updateModeControls);

bpmSlider.addEventListener("input", () => {
  const bpm = Number(bpmSlider.value);
  bpmValue.value = `${bpm} BPM`;
  if (!melodyInfo || melodyInfo.mode !== "melody") return;
  if (bpm === 0) {
    if (!player.paused) {
      pausedForZeroBpm = true;
      player.pause();
    }
    status.textContent = "0 BPM — melodija je pauzirana.";
    return;
  }
  try {
    player.playbackRate = bpm / baseBpm;
    Object.values(fxUnits).forEach(unit => {
      if (unit.updateTempo) unit.updateTempo(bpm);
    });
  } catch (error) {
    status.textContent = `Preglednik ne može primijeniti ${bpm} BPM: ${error.message}`;
    return;
  }
  if (pausedForZeroBpm) {
    pausedForZeroBpm = false;
    player.play().then(() => {
      status.textContent = "Melodija se reproducira u ponavljanju.";
    }).catch(error => {
      status.textContent = `Ne mogu nastaviti reprodukciju: ${error.message}`;
    });
  } else if (!player.paused) {
    status.textContent = `Melodija se reproducira u ponavljanju (${bpm} BPM).`;
  }
});

function createMixUnit(processorInput, processorOutput, options = {}) {
  const input = audioContext.createGain();
  const output = audioContext.createGain();
  const dry = audioContext.createGain();
  const send = audioContext.createGain();
  const wet = audioContext.createGain();
  dry.gain.value = 1;
  send.gain.value = 0;
  wet.gain.value = 0;
  input.connect(dry);
  dry.connect(output);
  input.connect(send);
  send.connect(processorInput);
  processorOutput.connect(wet);
  wet.connect(output);
  return {
    input,
    output,
    dry,
    send,
    wet,
    apply(enabled) {
      const now = audioContext.currentTime;
      const set = (param, value) =>
        param.setTargetAtTime(value, now, 0.025);
      set(dry.gain, enabled ? (options.gate ? 0 : 0.72) : 1);
      set(wet.gain, enabled ? (options.gate ? 1 : 0.28) : 0);
      set(send.gain, enabled ? 1 : 0);
    }
  };
}

function createImpulseResponse(context, seconds) {
  const length = Math.floor(context.sampleRate * seconds);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let index = 0; index < length; index++) {
      const fade = (1 - index / length) ** 3;
      data[index] = (Math.random() * 2 - 1) * fade;
    }
  }
  return impulse;
}

async function ensureAudioGraph() {
  if (!audioContext) {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) throw new Error("Preglednik ne podržava Web Audio efekte.");
    audioContext = new AudioContextType();
    mediaSource = audioContext.createMediaElementSource(player);

    const distortion = audioContext.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let index = 0; index < curve.length; index++) {
      const x = (index * 2) / (curve.length - 1) - 1;
      curve[index] = (1 + 4) * x / (1 + 4 * Math.abs(x));
    }
    distortion.curve = curve;
    distortion.oversample = "4x";
    fxUnits.distortion = createMixUnit(distortion, distortion);

    const phaserInput = audioContext.createGain();
    const phaserFilters = [];
    let previousFilter = phaserInput;
    for (const frequency of [350, 700, 1400, 2800]) {
      const filter = audioContext.createBiquadFilter();
      filter.type = "allpass";
      filter.frequency.value = frequency;
      filter.Q.value = 0.8;
      previousFilter.connect(filter);
      previousFilter = filter;
      phaserFilters.push(filter);
    }
    const phaser = createMixUnit(phaserInput, previousFilter);
    const phaserLfo = audioContext.createOscillator();
    const phaserDepth = audioContext.createGain();
    phaserLfo.frequency.value = baseBpm / 480;
    phaserDepth.gain.value = 250;
    phaserLfo.connect(phaserDepth);
    phaserFilters.forEach(filter => phaserDepth.connect(filter.frequency));
    phaserLfo.start();
    phaser.updateTempo = bpm => {
      phaserLfo.frequency.setTargetAtTime(
        bpm / 480, audioContext.currentTime, 0.05
      );
    };
    fxUnits.phaser = phaser;

    const sweep = audioContext.createBiquadFilter();
    sweep.type = "lowpass";
    sweep.frequency.value = 1800;
    sweep.Q.value = 1.4;
    const filterUnit = createMixUnit(sweep, sweep);
    const filterLfo = audioContext.createOscillator();
    const filterDepth = audioContext.createGain();
    filterLfo.frequency.value = baseBpm / 480;
    filterDepth.gain.value = 1300;
    filterLfo.connect(filterDepth);
    filterDepth.connect(sweep.frequency);
    filterLfo.start();
    filterUnit.updateTempo = bpm => {
      filterLfo.frequency.setTargetAtTime(
        bpm / 480, audioContext.currentTime, 0.05
      );
    };
    fxUnits.filter = filterUnit;

    const delay = audioContext.createDelay(2);
    const delayFeedback = audioContext.createGain();
    delay.delayTime.value = Math.min(1.5, 45 / baseBpm);
    delayFeedback.gain.value = 0.38;
    delay.connect(delayFeedback);
    delayFeedback.connect(delay);
    const delayUnit = createMixUnit(delay, delay);
    delayUnit.updateTempo = bpm => {
      delay.delayTime.setTargetAtTime(
        Math.max(0.05, Math.min(1.5, 45 / bpm)),
        audioContext.currentTime,
        0.05
      );
    };
    fxUnits.delay = delayUnit;

    const convolver = audioContext.createConvolver();
    convolver.buffer = createImpulseResponse(audioContext, 2.4);
    fxUnits.reverb = createMixUnit(convolver, convolver);

    const gate = audioContext.createGain();
    gate.gain.value = 0.55;
    const gateUnit = createMixUnit(gate, gate, {gate: true});
    const gateLfo = audioContext.createOscillator();
    const gateDepth = audioContext.createGain();
    gateLfo.frequency.value = baseBpm / 30;
    gateDepth.gain.value = 0.45;
    gateLfo.connect(gateDepth);
    gateDepth.connect(gate.gain);
    gateLfo.start();
    gateUnit.updateTempo = bpm => {
      gateLfo.frequency.setTargetAtTime(
        bpm / 30, audioContext.currentTime, 0.05
      );
    };
    fxUnits.gate = gateUnit;

    const orderedUnits = [
      fxUnits.distortion,
      fxUnits.phaser,
      fxUnits.filter,
      fxUnits.delay,
      fxUnits.reverb,
      fxUnits.gate
    ];
    mediaSource.connect(orderedUnits[0].input);
    orderedUnits.forEach((unit, index) => {
      if (index + 1 < orderedUnits.length) {
        unit.output.connect(orderedUnits[index + 1].input);
      } else {
        unit.output.connect(audioContext.destination);
      }
    });
  }
  if (audioContext.state === "suspended") await audioContext.resume();
}

async function toggleEffect(name, enabled) {
  try {
    await ensureAudioGraph();
    fxUnits[name].apply(enabled);
  } catch (error) {
    const control = document.querySelector(`[data-fx="${name}"]`);
    control.checked = false;
    status.textContent = `Ne mogu uključiti efekt: ${error.message}`;
  }
}

function disableEffects() {
  document.querySelectorAll("[data-fx]").forEach(control => {
    control.checked = false;
    if (fxUnits[control.dataset.fx]) fxUnits[control.dataset.fx].apply(false);
  });
}

document.querySelectorAll("[data-fx]").forEach(control => {
  control.addEventListener("change", () =>
    toggleEffect(control.dataset.fx, control.checked));
});

async function play(request) {
  if (request.kind === "molecule" && request.mode === "melody" &&
      Number(document.getElementById("bpm").value) === 0) {
    status.textContent = "Odaberite BPM veći od 0 za pokretanje melodije.";
    return;
  }
  status.textContent = "Generiram WAV...";
  document.querySelectorAll(".play").forEach(button => button.disabled = true);
  try {
    await ensureAudioGraph();
    const response = await fetch("/api/play", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(request)
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Generiranje nije uspjelo.");
    }
    const blob = await response.blob();
    const mode = response.headers.get("X-Sonification-Mode") || "faithful";
    const atoms = JSON.parse(decodeURIComponent(
      response.headers.get("X-Molecule-Atoms") || "%5B%5D"));
    const events = JSON.parse(decodeURIComponent(
      response.headers.get("X-Melody-Events") || "%5B%5D"));
    if (player.dataset.objectUrl) URL.revokeObjectURL(player.dataset.objectUrl);
    const objectUrl = URL.createObjectURL(blob);
    player.dataset.objectUrl = objectUrl;
    player.src = objectUrl;
    if (request.kind === "molecule") {
      melodyInfo = {mode, atoms, events};
      document.getElementById("melody-visualization").hidden = false;
      updateMelodyDisplay();
    } else {
      melodyInfo = null;
      document.getElementById("melody-visualization").hidden = true;
      highlightElements(atoms);
    }
    updateModeControls();
    player.loop = request.kind === "molecule" && mode === "melody";
    if (!player.loop) disableEffects();
    player.playbackRate = player.loop
      ? Number(document.getElementById("bpm").value) / baseBpm
      : 1;
    player.preservesPitch = true;
    pausedForZeroBpm = false;
    try {
      await player.play();
      status.textContent = player.loop
        ? "Melodija se reproducira u ponavljanju."
        : "WAV se reproducira.";
    } catch {
      status.textContent = "WAV je spreman; pritisnite play ako je preglednik blokirao automatsku reprodukciju.";
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    document.querySelectorAll(".play").forEach(button => button.disabled = false);
  }
}

document.getElementById("elements-tab").addEventListener("click", event => {
  document.getElementById("elements-panel").hidden = false;
  document.getElementById("molecules-panel").hidden = true;
  document.getElementById("elements-tab").classList.add("active");
  document.getElementById("molecules-tab").classList.remove("active");
});
document.getElementById("molecules-tab").addEventListener("click", () => {
  document.getElementById("elements-panel").hidden = true;
  document.getElementById("molecules-panel").hidden = false;
  document.getElementById("molecules-tab").classList.add("active");
  document.getElementById("elements-tab").classList.remove("active");
});
document.getElementById("play-elements").addEventListener("click", () => {
  if (!selected.size) {
    status.textContent = "Odaberite barem jedan element.";
    return;
  }
  play({kind: "elements", symbols: [...selected]});
});
document.getElementById("play-molecule").addEventListener("click", () => {
  play({
    kind: "molecule",
    file_name: document.getElementById("molecule").value,
    mode: document.getElementById("mode").value
  });
});

fetch("/api/catalog").then(response => response.json()).then(data => {
  catalog = data;
  baseBpm = data.base_bpm;
  bpmSlider.value = baseBpm;
  bpmValue.value = `${baseBpm} BPM`;
  renderTable();
  renderTable("melody-");
  const selector = document.getElementById("molecule");
  data.molecules.forEach(item => {
    const option = document.createElement("option");
    option.value = item.file_name;
    option.textContent = `${item.name} (${item.formula})`;
    selector.append(option);
  });
  document.getElementById("play-molecule").disabled = !data.molecules.length;
  if (!data.molecules.length) selector.innerHTML = "<option>Nema dostupnih spektara</option>";
  status.textContent = `${data.elements.length} elemenata; ${data.molecules.length} NIST molekula sa spektrom.`;
}).catch(error => status.textContent = `Ne mogu učitati katalog: ${error.message}`);
</script>
</body>
</html>
"""


def available_molecules() -> list[dict[str, str]]:
    manifest_path = SPECTRA_DIR / "manifest.json"
    if not manifest_path.exists():
        return []
    try:
        entries = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ValueError(f"Ne mogu pročitati {manifest_path}: {error}") from error

    result = []
    for entry in entries:
        if entry.get("status") not in ("downloaded", "already_valid"):
            continue
        file_name = entry.get("file_name", "")
        if Path(file_name).name != file_name or not file_name.endswith(".jdx"):
            continue
        spectrum_path = SPECTRA_DIR / file_name
        if not spectrum_path.is_file():
            continue
        valid, reason = validate_jcamp(spectrum_path.read_bytes())
        if not valid:
            raise ValueError(f"Neispravan spektar {file_name}: {reason}")
        result.append(
            {
                "name": entry["name"],
                "formula": entry["formula"],
                "file_name": file_name,
            }
        )
    return result


def read_audio_spectrum(path: Path) -> list[tuple[float, float]]:
    try:
        spectrum, _ = synth.read_jcamp(path)
        return spectrum
    except ValueError as error:
        if "DELTAX" not in str(error):
            raise

    text = path.read_bytes().decode("latin-1", errors="replace")
    headers: dict[str, str] = {}
    data_lines: list[str] = []
    reading_xydata = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line.startswith("##"):
            key, separator, value = line[2:].partition("=")
            normalized_key = key.strip().upper()
            if normalized_key == "XYDATA":
                reading_xydata = True
                continue
            if normalized_key == "END":
                break
            if separator:
                headers[normalized_key] = value.strip()
        elif reading_xydata and line:
            data_lines.append(line)

    try:
        first_x = float(headers["FIRSTX"])
        last_x = float(headers["LASTX"])
        point_count = int(headers["NPOINTS"])
    except (KeyError, ValueError) as error:
        raise ValueError(f"{path.name}: cannot infer missing DELTAX.") from error
    if point_count < 2 or not data_lines:
        raise ValueError(f"{path.name}: incomplete JCAMP-DX XYDATA.")

    delta_x = (last_x - first_x) / (point_count - 1)
    x_factor = float(headers.get("XFACTOR", "1"))
    y_factor = float(headers.get("YFACTOR", "1"))
    number_pattern = re.compile(
        r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?"
    )
    spectrum: list[tuple[float, float]] = []
    for line in data_lines:
        values = number_pattern.findall(line)
        if len(values) < 2:
            continue
        x_start = float(values[0]) * x_factor
        for index, value in enumerate(values[1:]):
            if len(spectrum) >= point_count:
                break
            x = x_start + index * delta_x
            if x <= last_x:
                spectrum.append((x, float(value) * y_factor))
        if len(spectrum) >= point_count:
            break
    if len(spectrum) != point_count:
        raise ValueError(
            f"{path.name}: expected {point_count} points, got {len(spectrum)}."
        )

    x_units = headers.get("XUNITS", "").upper()
    if x_units in ("MICROMETERS", "MICROMETER", "UM"):
        spectrum = [(10000.0 / x, y) for x, y in spectrum if x > 0]
    elif x_units not in ("1/CM", "CM-1", "CM^-1", "WAVENUMBERS"):
        raise ValueError(f"{path.name}: unsupported XUNITS {x_units!r}.")

    y_units = headers.get("YUNITS", "").upper()
    if "TRANSMITTANCE" in y_units:
        maximum = max(y for _, y in spectrum)
        if maximum > 1.5:
            spectrum = [(x, 1.0 - y / 100.0) for x, y in spectrum]
        else:
            spectrum = [(x, 1.0 - y) for x, y in spectrum]

    minimum_y = min(y for _, y in spectrum)
    maximum_y = max(y for _, y in spectrum)
    spread = maximum_y - minimum_y
    if spread == 0:
        raise ValueError(f"{path.name}: spectrum has no intensity variation.")
    normalized = [(x, (y - minimum_y) / spread) for x, y in spectrum]
    return sorted(normalized, key=lambda point: point[0])


def catalog() -> dict[str, object]:
    elements = [
        {"symbol": symbol, "atomic_number": number}
        for symbol, number in synth.ATOMIC_NUMBER.items()
    ]
    return {
        "elements": elements,
        "atomic_numbers": synth.ATOMIC_NUMBER,
        "periods": PERIODS,
        "lanthanides": LANTHANIDES,
        "actinides": ACTINIDES,
        "base_bpm": BASE_BPM,
        "molecules": available_molecules(),
    }


def generate_wav(
    request: dict[str, object],
    output_dir: Path = AUDIO_DIR,
) -> tuple[Path, str, dict[str, object]]:
    # Rezultat sadržava putanju, način i IR događaje; HTTP zaglavlja ih prenose u preglednik za vizualizaciju.
    output_dir.mkdir(parents=True, exist_ok=True)
    kind = request.get("kind")
    if kind == "elements":
        symbols = request.get("symbols")
        if (
            not isinstance(symbols, list)
            or not symbols
            or any(not isinstance(symbol, str) for symbol in symbols)
            or len(set(symbols)) != len(symbols)
            or any(symbol not in synth.ATOMIC_NUMBER for symbol in symbols)
        ):
            raise ValueError("Odaberite jedan ili više valjanih elemenata.")
        symbols.sort(key=lambda symbol: synth.ATOMIC_NUMBER[symbol])
        output_path = output_dir / ("atomi_" + "_".join(symbols) + ".wav")
        synth.generate_audio(symbols, [], [], output_path)
        return output_path, output_path.name, {
            "mode": "elements",
            "atoms": symbols,
            "events": [],
        }

    if kind == "molecule":
        mode = request.get("mode", "faithful")
        if mode not in ("faithful", "melody"):
            raise ValueError("Odaberite valjani način reprodukcije.")
        file_name = request.get("file_name")
        molecule = next(
            (
                item
                for item in available_molecules()
                if item["file_name"] == file_name
            ),
            None,
        )
        if molecule is None:
            raise ValueError("Odaberite molekulu s valjanim NIST spektrom.")
        spectrum_path = SPECTRA_DIR / molecule["file_name"]
        spectrum = read_audio_spectrum(spectrum_path)
        atoms = synth.parse_formula(molecule["formula"])
        peaks = synth.find_peaks(spectrum)
        events: list[dict[str, object]] = []
        output_name = re.sub(
            r"[^A-Za-z0-9_-]", "_", Path(molecule["file_name"]).stem
        ) + ("_melodija.wav" if mode == "melody" else ".wav")
        output_path = output_dir / output_name
        if mode == "melody":
            from sonification import generate_melody

            events = generate_melody(atoms, peaks, output_path)
        else:
            synth.generate_audio(
                atoms,
                peaks,
                synth.make_background(spectrum),
                output_path,
            )
        return output_path, output_path.name, {
            "mode": mode,
            "atoms": list(dict.fromkeys(atoms)),
            "events": events,
        }

    raise ValueError("Nepoznata vrsta zvuka.")


class RequestHandler(BaseHTTPRequestHandler):
    def send_json(self, status_code: int, data: dict[str, object]) -> None:
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:
        if self.path in ("/", "/index.html"):
            payload = PAGE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        elif self.path == "/api/catalog":
            try:
                self.send_json(200, catalog())
            except (OSError, ValueError, KeyError) as error:
                self.send_json(500, {"error": str(error)})
        else:
            self.send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        if self.path != "/api/play":
            self.send_json(404, {"error": "Not found"})
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length <= 0 or content_length > 16_384:
                raise ValueError("Neispravna veličina zahtjeva.")
            request = json.loads(self.rfile.read(content_length).decode("utf-8"))
            if not isinstance(request, dict):
                raise ValueError("Neispravan zahtjev.")
            output_path, output_name, visualization = generate_wav(request)
            payload = output_path.read_bytes()
        except (OSError, UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
            self.send_json(400, {"error": str(error)})
            return

        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header(
            "Content-Disposition", f'inline; filename="{output_name}"'
        )
        self.send_header("X-Sonification-Mode", str(visualization["mode"]))
        self.send_header(
            "X-Molecule-Atoms",
            quote(json.dumps(visualization["atoms"], ensure_ascii=True), safe=""),
        )
        self.send_header(
            "X-Melody-Events",
            quote(json.dumps(visualization["events"], ensure_ascii=True), safe=""),
        )
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", 0), RequestHandler)
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"Kemijski Synth je dostupan na {url}")
    print("Za zaustavljanje zatvorite terminal ili pritisnite Ctrl+C.")
    threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nZaustavljam lokalno sučelje.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
