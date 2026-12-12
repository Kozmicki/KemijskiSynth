import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";

// Integracijski test pokreće stvarnu Electron aplikaciju i provjerava korisničke, patchbay i WAV tokove.
const temporary = await mkdtemp(path.join(os.tmpdir(), "kemijski-synth-test-"));
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1",
  "--port", "5173", "--strictPort", ...(process.env.VITE_FORCE ? ["--force"] : [])],
  { stdio: ["ignore", "pipe", "pipe"] });
if (process.env.VITE_FORCE) {
  vite.stdout.on("data", chunk => process.stdout.write(chunk));
  vite.stderr.on("data", chunk => process.stderr.write(chunk));
}
let app;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Vite se nije pokrenuo.")), 30000);
    const output = chunk => {
      const text = chunk.toString();
      if (text.includes("Local:")) { clearTimeout(timer); resolve(); }
      if (text.includes("Error:")) { clearTimeout(timer); reject(new Error(text)); }
    };
    vite.stdout.on("data", output);
    vite.stderr.on("data", output);
    vite.on("exit", code => { clearTimeout(timer); reject(new Error(`Vite je završio: ${code}`)); });
  });
  app = await _electron.launch({
    executablePath: electron,
    args: [".", `--user-data-dir=${temporary}`],
    env: { ...process.env, NODE_ENV: "development" },
    timeout: 60000,
  });
  const page = await app.firstWindow();
  const clearModulation = async () => {
    const cables = page.locator('.patch-cable-hit[data-from="lfo.cv"], .patch-cable-hit[data-from="env.cv"]');
    while (await cables.count()) {
      const count = await cables.count();
      await cables.first().focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(previous =>
        document.querySelectorAll('.patch-cable-hit[data-from="lfo.cv"], .patch-cable-hit[data-from="env.cv"]').length < previous, count);
    }
  };
  assert.equal(await page.title(), "Chem Music Studio live");
  await page.getByText("CHEM MUSIC STUDIO / LIVE", { exact: true }).waitFor();
  await page.getByText("Chem Music Studio live", { exact: true }).waitFor();
  const nativeMenu = await app.evaluate(({ Menu }) => {
    const menu = Menu.getApplicationMenu();
    const file = menu.items.find(item => item.label === "File");
    return file.submenu.items.map(item => item.label);
  });
  assert.deepEqual(nativeMenu.slice(0, 4), ["New project", "Open project", "Save project", "Export WAV"]);
  for (const label of ["Studio", "Periodic table", "Molecules", "IR spectra", "Library", "Settings"]) {
    assert.ok(nativeMenu.includes(label), `File menu missing ${label}`);
  }
  assert.equal(await page.getByLabel("Play mode").inputValue(), "modular");
  assert.equal(await page.getByLabel("Modular source").inputValue(), "both");
  await page.getByRole("heading", { name: "Patchbay" }).waitFor();
  assert.ok(await page.locator(".patch-cable-hit").count() > 0);
  for (const [from, to] of [["vco.out", "vcaMixer.ch1.in"], ["vca.out", "mixer.ch1.in"],
    ["molecule.out", "vcaMixer.ch4.in"], ["drums.out", "mixer.ch3.in"],
    ["seq.audio", "mixer.ch2.in"], ["mixer.out", "output.in"],
    ["seq.pitch", "vco.pitch"], ["seq.gate", "env.gate"]]) {
    assert.equal(await page.locator(`.patch-cable-hit[data-from="${from}"][data-to="${to}"]`).count(), 1);
  }
  const adsrInfo = page.getByRole("button", { name: "ADSR module info", exact: true });
  const adsrTip = page.locator("#rack-info-adsr");
  assert.equal(await adsrTip.isVisible(), false);
  await adsrInfo.hover();
  assert.equal(await adsrTip.isVisible(), true);
  assert.match(await adsrTip.innerText(), /The envelope starts with each layer/);
  assert.equal(await page.locator('[data-rack-id="adsr"] > .hint').count(), 0);
  await page.locator('[data-rack-id="adsr"] .rack-module-title').hover();
  assert.equal(await adsrTip.isVisible(), false);
  const vcfInfo = page.getByRole("button", { name: "VCF ADSR module info" });
  await vcfInfo.focus();
  assert.equal(await page.locator("#rack-info-vcf-envelope").isVisible(), true);
  assert.match(await page.locator("#rack-info-vcf-envelope").innerText(), /shapes cutoff for each note/);
  await vcfInfo.blur();
  const initialCableCount = await page.locator(".patch-cable-hit").count();
  await page.getByRole("button", { name: "Acid preset" }).click();
  assert.equal(await page.getByLabel("Play mode").inputValue(), "modular");
  assert.equal(await page.getByLabel("Modular source").inputValue(), "both");
  assert.equal(await page.locator(".patch-cable-hit").count(), initialCableCount);
  const sidebarWidth = (await page.locator(".sidebar").boundingBox()).width;
  for (const [button, zoom] of [["Zoom out modules", 0.9], ["Zoom in modules", 1], ["Zoom in modules", 1.1]]) {
    await page.getByRole("button", { name: button }).click();
    assert.equal((await page.locator(".sidebar").boundingBox()).width, sidebarWidth);
    await page.waitForFunction(expected => {
      const board = document.querySelector(".patchbay-board");
      const scale = board.getBoundingClientRect().width / board.offsetWidth;
      const port = board.querySelector('[data-port="vco.out"]').getBoundingClientRect();
      const cable = board.querySelector('.patch-cable-hit[data-from="vco.out"]');
      if (!cable) return false;
      const point = cable.getPointAtLength(0).matrixTransform(cable.getScreenCTM());
      return Math.abs(scale - expected) < 0.01 &&
        Math.abs(point.x - (port.left + port.width / 2)) < 1 &&
        Math.abs(point.y - (port.top + port.height / 2)) < 1;
    }, zoom);
  }
  await page.getByRole("button", { name: "Zoom out modules" }).click();
  const dividerGaps = await page.locator(".rack-jacks, .mixer-strip-jacks").evaluateAll(jacks =>
    jacks.map(jack => {
      const previous = jack.previousElementSibling;
      const lineOffset = parseFloat(getComputedStyle(jack, "::before").top);
      const scale = jack.getBoundingClientRect().width / jack.offsetWidth;
      return previous ? (jack.getBoundingClientRect().top + lineOffset * scale -
        previous.getBoundingClientRect().bottom) / scale : null;
    }).filter(gap => gap !== null));
  assert.ok(dividerGaps.length > 30 && dividerGaps.every(gap => gap >= 9),
    `Expected space above module dividers: ${JSON.stringify(dividerGaps)}`);
  await clearModulation();
  await page.locator('[data-port="tempo.clock"]').click();
  await page.locator('[data-port="drums.accent.in"]').click();
  const accentCable = page.locator('.patch-cable-hit[data-from="tempo.clock"][data-to="drums.accent.in"]');
  await accentCable.waitFor();
  await accentCable.focus();
  await page.keyboard.press("Enter");
  await accentCable.waitFor({ state: "detached" });
  assert.equal(await page.locator('[data-port="drums.accent.out"]').count(), 1);
  for (const id of ["seq.gate.in", "seq.gate", "drums.gate.in", "drums.gate"]) {
    assert.equal(await page.locator(`[data-port="${id}"]`).count(), 1, id);
  }
  for (const id of ["seq", "drums"]) {
    const groups = page.locator(`[data-rack-id="${id}"] .sequencer-jacks > div`);
    assert.equal(await groups.nth(0).locator(".patch-port-row.output").count(), 0);
    assert.equal(await groups.nth(1).locator(".patch-port-row.input").count(), 0);
  }
  await page.getByLabel("Drum pattern").selectOption("four-floor");
  assert.equal(await page.getByLabel("Kick step 1", { exact: true }).getAttribute("aria-pressed"), "true");
  await page.getByLabel("Accent step 1", { exact: true }).click();
  await page.getByLabel("Accent volume", { exact: true }).fill("900");
  const drumPatternPath = path.join(temporary, "drums.json");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, drumPatternPath);
  await page.getByRole("button", { name: "Save drum pattern" }).click();
  await page.getByText("Drum pattern saved.").waitFor();
  await page.getByLabel("Drum pattern").selectOption("empty");
  await page.getByRole("button", { name: "Load drum pattern" }).click();
  await page.getByText("Drum pattern loaded.").waitFor();
  assert.equal(await page.getByLabel("Drum pattern").inputValue(), "custom");
  assert.equal(await page.getByLabel("Accent step 1", { exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByLabel("Accent volume", { exact: true }).inputValue(), "900");
  assert.equal(JSON.parse(await readFile(drumPatternPath, "utf8")).accentVolume, 1.8);
  await page.getByRole("button", { name: "Play drums" }).click();
  await page.getByRole("button", { name: "Stop drums" }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".drum-step.playing").length === 5);
  const initialDrumStep = await page.locator(".drum-accent.playing").getAttribute("aria-label");
  await page.waitForFunction(previous =>
    document.querySelector(".drum-accent.playing")?.getAttribute("aria-label") !== previous, initialDrumStep);
  const tempoKnob = page.getByLabel("Melody and effects tempo", { exact: true });
  await tempoKnob.fill("0");
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".drum-step.playing").count(), 0);
  await tempoKnob.fill("500");
  await page.waitForFunction(() => document.querySelectorAll(".drum-step.playing").length === 5);
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 3 signal level"]').getAttribute("aria-valuenow")) > 0,
    null, { timeout: 10000 });
  assert.equal(await page.getByLabel("Channel 2 signal level").getAttribute("aria-valuenow"), "0.00");
  await page.getByLabel("Channel 3 level", { exact: true }).fill("0");
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 3 signal level"]').getAttribute("aria-valuenow")) === 0,
    null, { timeout: 10000 });
  await page.getByLabel("Channel 3 level", { exact: true }).fill("1");
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 3 signal level"]').getAttribute("aria-valuenow")) > 0,
    null, { timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Play/ }).first().click();
  await page.getByText("PLAYING", { exact: true }).waitFor();
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 2 signal level"]').getAttribute("aria-valuenow")) > 0,
    null, { timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).first().click();
  await page.getByRole("button", { name: "Play drums" }).waitFor();
  assert.equal(await page.locator(".drum-step.playing").count(), 0);
  await page.locator(".transport").getByRole("button", { name: /Play/ }).first().click();
  await page.getByText("PLAYING", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Play drums" }).click();
  await page.getByRole("button", { name: "Stop drums" }).waitFor();
  await page.getByRole("button", { name: "Stop drums" }).click();
  assert.equal(await page.getByText("PLAYING", { exact: true }).count(), 1);
  assert.equal(await page.locator(".drum-step.playing").count(), 0);
  await page.getByRole("button", { name: "Play drums" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".drum-step.playing").length === 5);
  await page.getByRole("button", { name: "Stop drums" }).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".drum-step.playing").count(), 0);
  await page.getByRole("button", { name: "Stop bass" }).click();
  assert.equal(await page.getByText("PLAYING", { exact: true }).count(), 1);
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 2 signal level"]').getAttribute("aria-valuenow")) === 0,
    null, { timeout: 10000 });
  await page.getByRole("button", { name: "Play bass" }).click();
  await page.getByRole("button", { name: "Stop bass" }).waitFor();
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 2 signal level"]').getAttribute("aria-valuenow")) > 0,
    null, { timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).first().click();
  await page.getByRole("button", { name: "Play bass" }).click();
  await page.getByRole("button", { name: "Stop bass" }).waitFor();
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Channel 2 signal level"]').getAttribute("aria-valuenow")) > 0,
    null, { timeout: 10000 });
  await page.getByRole("button", { name: "Play drums" }).click();
  await page.getByRole("button", { name: "Stop drums" }).waitFor();
  await page.getByRole("button", { name: "Stop bass" }).click();
  await page.getByRole("button", { name: "Stop drums" }).waitFor();
  await page.getByRole("button", { name: "Play bass" }).click();
  await page.getByRole("button", { name: "Stop drums" }).click();
  await page.getByRole("button", { name: "Stop bass" }).waitFor();
  await page.getByRole("button", { name: "Stop bass" }).click();
  const lfo2 = page.locator('[data-rack-id="lfo2"]');
  for (const target of ["lfo2.rate", "lfo2.depth", "mixer.ch6.gain", "mixer.ch6.level", "env.attack"]) {
    const cables = page.locator(`.patch-cable-hit[data-to="${target}"]`);
    while (await cables.count()) {
      const count = await cables.count();
      await cables.first().focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(([id, previous]) =>
        document.querySelectorAll(`.patch-cable-hit[data-to="${id}"]`).length < previous, [target, count]);
    }
  }
  while (await page.locator(".patch-cable-hit").count() > 29) {
    const cable = page.locator('.patch-cable-hit[data-from="lfo.cv"], .patch-cable-hit[data-from="env.cv"]').first();
    const count = await page.locator(".patch-cable-hit").count();
    await cable.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(previous => document.querySelectorAll(".patch-cable-hit").length < previous, count);
  }
  await lfo2.locator('input[type="checkbox"]').check();
  await lfo2.getByLabel("Rate", { exact: true }).fill("500");
  await lfo2.getByLabel("Depth", { exact: true }).fill("1000");
  const gain = page.getByLabel("Channel 6 gain", { exact: true });
  const originalGain = await gain.inputValue();
  const fader = page.getByLabel("Channel 6 level", { exact: true });
  const originalFader = await fader.inputValue();
  const attack = page.locator('[data-rack-id="adsr"]').getByLabel("Attack", { exact: true });
  const originalAttack = await attack.inputValue();
  for (const target of ["mixer.ch6.gain", "mixer.ch6.level", "env.attack"]) {
    await page.locator('[data-port="lfo2.cv"]').click();
    await page.locator(`[data-port="${target}"]`).click();
    await page.locator(`.patch-cable-hit[data-from="lfo2.cv"][data-to="${target}"]`).waitFor();
  }
  assert.equal(await gain.isDisabled(), true);
  assert.equal(await fader.isDisabled(), true);
  assert.equal(await attack.isDisabled(), true);
  await gain.locator("..").dblclick({ force: true });
  assert.equal(await gain.inputValue(), originalGain);
  await page.locator(".transport").getByRole("button", { name: /Play/ }).first().click();
  await page.getByText("PLAYING", { exact: true }).waitFor();
  const gainSamples = [];
  const faderSamples = [];
  const attackSamples = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(120);
    gainSamples.push(Number(await gain.inputValue()));
    faderSamples.push(Number(await fader.inputValue()));
    attackSamples.push(Number(await attack.inputValue()));
  }
  assert.ok(Math.max(...gainSamples) - Math.min(...gainSamples) > 100, `CV should move gain: ${gainSamples}`);
  assert.ok(Math.max(...faderSamples) - Math.min(...faderSamples) > 0.1, `CV should move fader: ${faderSamples}`);
  assert.ok(Math.max(...attackSamples) - Math.min(...attackSamples) > 100, `Note-triggered CV should move attack: ${attackSamples}`);
  await lfo2.locator('input[type="checkbox"]').uncheck();
  await page.waitForFunction(expected => {
    const input = document.querySelector('[aria-label="Channel 6 gain"]');
    return Math.abs(Number(input.value) - Number(expected)) < 3;
  }, originalGain);
  for (const target of ["mixer.ch6.gain", "mixer.ch6.level", "env.attack"]) {
    const cable = page.locator(`.patch-cable-hit[data-from="lfo2.cv"][data-to="${target}"]`);
    await cable.focus();
    await page.keyboard.press("Enter");
    await cable.waitFor({ state: "detached" });
  }
  assert.equal(await gain.isDisabled(), false);
  assert.equal(await gain.inputValue(), originalGain);
  assert.equal(await fader.isDisabled(), false);
  assert.equal(await fader.inputValue(), originalFader);
  assert.equal(await attack.isDisabled(), false);
  assert.equal(await attack.inputValue(), originalAttack);
  for (const source of ["lfo2.cv", "env.cv"]) {
    await page.locator(`[data-port="${source}"]`).click();
    await page.locator('[data-port="mixer.ch6.gain"]').click();
    await page.locator(`.patch-cable-hit[data-from="${source}"][data-to="mixer.ch6.gain"]`).waitFor();
  }
  for (const [source, locked] of [["lfo2.cv", true], ["env.cv", false]]) {
    const cable = page.locator(`.patch-cable-hit[data-from="${source}"][data-to="mixer.ch6.gain"]`);
    await cable.focus();
    await page.keyboard.press("Enter");
    await cable.waitFor({ state: "detached" });
    assert.equal(await gain.isDisabled(), locked);
  }
  const measuredCv = await page.evaluate(async () => {
    const { AudioEngine, initialAudioSettings } = await import("/src/audio/audioEngine.js");
    const engine = new AudioEngine();
    const settings = structuredClone(initialAudioSettings);
    settings.mode = "modular";
    settings.synth.lfo = { enabled: true, waveform: "sine", rate: 1, depth: 0.8, target: "filter" };
    settings.filter.q = 2;
    settings.mixer.channels[0].gain = 1;
    settings.patchbay.cables.push({ from: "lfo.cv", to: "mixer.ch1.gain" },
      { from: "lfo.cv", to: "vcf.resonance" });
    await engine.play({ H: 2, O: 1 }, null, settings);
    const analyser = engine.graph.lfoDepths.lfo.context.rawContext.createAnalyser();
    analyser.fftSize = 64;
    engine.graph.lfoDepths.lfo.connect(analyser);
    const waveform = new Float32Array(64);
    const samples = [];
    await new Promise(resolve => setTimeout(resolve, 300));
    for (let i = 0; i < 12; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
      analyser.getFloatTimeDomainData(waveform);
      const source = waveform[waveform.length - 1];
      const values = engine.cvValues();
      samples.push({ source, gain: values["mixer.ch1.gain"], resonance: values["vcf.resonance"] });
    }
    analyser.disconnect();
    engine.stop();
    return samples;
  });
  assert.ok(measuredCv.every(sample =>
    Math.abs(sample.gain - Math.max(0, Math.min(2, 1 + 0.8 * sample.source))) < 0.04 &&
    Math.abs(sample.resonance - (2 + 0.9 * sample.source)) < 0.04),
  `CV displays must reflect the audio signal: ${JSON.stringify(measuredCv)}`);
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByText("New project.").waitFor();
  const rackIds = await page.locator("[data-rack-id]").evaluateAll(nodes => nodes.map(node => node.dataset.rackId));
  assert.equal(new Set(rackIds).size, rackIds.length);
  assert.equal(rackIds.length, 33);
  const rackState = async () => page.evaluate(() => ({
    cables: [...document.querySelectorAll(".patch-cable-hit")].map(path => [path.dataset.from, path.dataset.to]),
    vco: document.querySelector('.patch-module-vco input[aria-label="VCO level"]').value,
    layers: [...document.querySelectorAll(".patch-mix-engine .knob-input")].map(input => input.value),
  }));
  const beforeMove = await rackState();
  const readRackLayout = () => page.evaluate(() => JSON.parse(localStorage.getItem("chem-music-studio-rack-layout")));
  await page.waitForFunction(() => Array.isArray(
    JSON.parse(localStorage.getItem("chem-music-studio-rack-layout"))?.rows));
  const layoutBeforeMove = await readRackLayout();
  assert.deepEqual([...layoutBeforeMove.rows.flat()].sort(), [...rackIds].sort());
  const fullRowIndex = layoutBeforeMove.rows.findIndex(row =>
    row.some(id => ["mixer", "seq", "drums"].includes(id)));
  const sourceRowIndex = layoutBeforeMove.rows.findIndex((_, index) =>
    index !== fullRowIndex && index !== 0);
  const fullRow = layoutBeforeMove.rows[fullRowIndex];
  const fullRowTarget = fullRow[0];
  const sourceId = layoutBeforeMove.rows[sourceRowIndex][0];
  await page.locator(`[data-rack-id="${sourceId}"] .rack-drag-handle`)
    .dragTo(page.locator(`[data-rack-id="${fullRowTarget}"]`));
  const layoutAfterFullRowDrop = await readRackLayout();
  const fullRowAfterDrop = layoutAfterFullRowDrop.rows.findIndex(row => row.includes(fullRowTarget));
  const sourceRowAfterDrop = layoutAfterFullRowDrop.rows.findIndex(row => row.includes(sourceId));
  assert.deepEqual(layoutAfterFullRowDrop.rows[fullRowAfterDrop], fullRow);
  assert.deepEqual(layoutAfterFullRowDrop.rows[sourceRowAfterDrop], [sourceId]);
  assert.equal(sourceRowAfterDrop, fullRowAfterDrop + 1);
  assert.deepEqual(await rackState(), beforeMove);

  const visualRows = () => page.locator("[data-rack-id]").evaluateAll(nodes => {
    const groups = new Map();
    for (const node of nodes) {
      const row = Number(node.dataset.rackGridRow);
      const bounds = node.getBoundingClientRect();
      const current = groups.get(row) || { row, top: bounds.top, bottom: bounds.bottom, modules: [] };
      current.top = Math.min(current.top, bounds.top);
      current.bottom = Math.max(current.bottom, bounds.bottom);
      current.modules.push({ id: node.dataset.rackId, left: bounds.left });
      groups.set(row, current);
    }
    return [...groups.values()].map(row => ({
      ...row, modules: row.modules.sort((left, right) => left.left - right.left),
    })).sort((left, right) => left.row - right.row);
  });
  const gapSourceId = await page.locator('[data-rack-grid-row="2"]').first().getAttribute("data-rack-id");
  const sourceHandle = page.locator(`[data-rack-id="${gapSourceId}"] .rack-drag-handle`);
  await sourceHandle.scrollIntoViewIfNeeded();
  const sourceGridRow = Number(await page.locator(`[data-rack-id="${gapSourceId}"]`)
    .getAttribute("data-rack-grid-row"));
  const rowsBeforeScroll = await visualRows();
  const targetRowBeforeScroll = rowsBeforeScroll.find(row => row.row === sourceGridRow);
  const gapBeforeScroll = (rowsBeforeScroll[0].bottom + targetRowBeforeScroll.top) / 2;
  await page.locator(".workspace").evaluate((workspace, gap) => {
    workspace.scrollTop += gap - innerHeight / 2;
  }, gapBeforeScroll);
  const rowsBeforeGapDrop = await visualRows();
  const targetRow = rowsBeforeGapDrop.find(row => row.row === sourceGridRow);
  const precedingRow = rowsBeforeGapDrop.filter(row => row.row < sourceGridRow).at(-1);
  const gap = (precedingRow.bottom + targetRow.top) / 2;
  const nextRowFirstId = targetRow.modules.find(module => module.id !== gapSourceId)?.id ||
    rowsBeforeGapDrop.find(row => row.row > sourceGridRow).modules[0].id;
  const rackBounds = await page.locator(".patch-rack-controls").boundingBox();
  const handleBounds = await sourceHandle.boundingBox();
  const gapSourceRowBefore = layoutAfterFullRowDrop.rows.find(row => row.includes(gapSourceId));
  const savedBeforeGapDrop = JSON.stringify(await readRackLayout());
  await page.mouse.move(handleBounds.x + handleBounds.width / 2, handleBounds.y + handleBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(rackBounds.x + rackBounds.width / 2, gap, { steps: 10 });
  await page.locator(".rack-row-drop-indicator").waitFor({ state: "visible", timeout: 1000 });
  await page.mouse.up();
  await page.waitForFunction(previous => JSON.stringify(
    JSON.parse(localStorage.getItem("chem-music-studio-rack-layout"))) !== previous, savedBeforeGapDrop);
  const layoutAfterGapDrop = await readRackLayout();
  assert.equal(layoutAfterGapDrop.rows.length,
    layoutAfterFullRowDrop.rows.length + Number(gapSourceRowBefore.length > 1));
  const gapRowIndex = layoutAfterGapDrop.rows.findIndex(row => row.includes(gapSourceId));
  const nextRowAfterGapDrop = layoutAfterGapDrop.rows.findIndex(row => row.includes(nextRowFirstId));
  assert.deepEqual(layoutAfterGapDrop.rows[gapRowIndex], [gapSourceId]);
  assert.equal(gapRowIndex + 1, nextRowAfterGapDrop);
  assert.deepEqual(await rackState(), beforeMove);

  const mergeId = layoutAfterGapDrop.rows[0][0];
  await page.locator(`[data-rack-id="${mergeId}"] .rack-drag-handle`)
    .dragTo(page.locator(`[data-rack-id="${gapSourceId}"]`));
  await page.waitForFunction(([first, second]) => JSON.parse(
    localStorage.getItem("chem-music-studio-rack-layout")).rows
    .some(row => row.includes(first) && row.includes(second)), [mergeId, gapSourceId]);
  let layoutAfterRowDrop = await readRackLayout();
  const gapRow = layoutAfterRowDrop.rows.find(row => row.includes(gapSourceId));
  assert.ok(gapRow.includes(mergeId));
  assert.deepEqual(await rackState(), beforeMove);
  await page.waitForFunction(() => {
    const board = document.querySelector(".patchbay-board");
    const port = board.querySelector('[data-port="vco.out"]').getBoundingClientRect();
    const bounds = board.getBoundingClientRect();
    const cable = board.querySelector('.patch-cable-hit[data-from="vco.out"]');
    const point = cable.getPointAtLength(0);
    return Math.abs(point.x - (port.left + port.width / 2 - bounds.left)) < 1 &&
      Math.abs(point.y - (port.top + port.height / 2 - bounds.top)) < 1;
  });
  await page.getByRole("button", { name: "New", exact: true }).click();
  const placementBeforeReload = await page.locator(`[data-rack-id="${gapSourceId}"]`)
    .evaluate(node => [node.dataset.rackGridRow, getComputedStyle(node).gridColumnStart]);
  await page.reload();
  await page.getByRole("heading", { name: "Patchbay" }).waitFor();
  await page.waitForFunction(() => Array.isArray(
    JSON.parse(localStorage.getItem("chem-music-studio-rack-layout"))?.rows));
  assert.deepEqual(await page.locator(`[data-rack-id="${gapSourceId}"]`)
    .evaluate(node => [node.dataset.rackGridRow, getComputedStyle(node).gridColumnStart]), placementBeforeReload);
  const gapIndexBeforeKeyboard = gapRow.indexOf(gapSourceId);
  const keyboardDirection = gapIndexBeforeKeyboard < gapRow.length - 1 ? "ArrowRight" : "ArrowLeft";
  const keyboardOffset = keyboardDirection === "ArrowRight" ? 1 : -1;
  await page.locator(`[data-rack-id="${gapSourceId}"] .rack-drag-handle`).focus();
  await page.keyboard.press(keyboardDirection);
  layoutAfterRowDrop = await readRackLayout();
  assert.equal(layoutAfterRowDrop.rows.find(row => row.includes(gapSourceId)).indexOf(gapSourceId),
    gapIndexBeforeKeyboard + keyboardOffset);
  await page.locator('[data-rack-id="drums"] .rack-drag-handle').focus();
  await page.keyboard.press("ArrowDown");
  const layoutAfterKeyboard = await readRackLayout();
  assert.deepEqual(layoutAfterKeyboard.rows.at(-1), ["drums"]);
  await page.getByRole("button", { name: "Reset layout" }).click();
  assert.equal(await page.locator('[data-rack-id="atoms"]').evaluate(node => node.dataset.rackGridRow), "1");
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") console.error(message.text()); });
  await page.getByRole("button", { name: /Library/ }).click();
  await page.getByLabel("Search spectra").fill("aceton");
  await page.getByRole("button", { name: /Acetone.*C3H6O/i }).click();
  const graph = page.getByRole("img", { name: "IR spectrum Acetone" });
  await graph.waitFor();
  assert.ok(await graph.locator(".spectrum-line").getAttribute("d"));
  assert.ok(await graph.locator(".peak-marker").count() > 0);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: /Studio/ }).first().click();
  await clearModulation();
  for (const layer of ["Atomic layer", "IR peaks", "IR background"]) {
    await page.getByLabel(`${layer} volume`, { exact: true }).dblclick();
    await page.getByLabel(`${layer} pan`, { exact: true }).dblclick();
  }
  for (const control of ["Attack", "Decay", "Sustain", "Release"]) {
    await page.locator(".patch-module-adsr").getByLabel(control, { exact: true }).dblclick();
  }
  for (const control of ["VCA level", "Mixer master gain", "Mixer master pan", "Mixer master level"]) {
    await page.getByLabel(control, { exact: true }).dblclick();
  }
  for (let channel = 1; channel <= 8; channel++) {
    await page.getByLabel(`Channel ${channel} gain`, { exact: true }).dblclick();
    await page.getByLabel(`Channel ${channel} pan`, { exact: true }).dblclick();
  }
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Space");
  await page.getByText("PLAYING", { exact: true }).waitFor();
  await page.keyboard.press("Space");
  await page.getByText("READY", { exact: true }).waitFor();
  const masterKeyboard = page.getByLabel("Master Volume");
  const masterInitial = await masterKeyboard.inputValue();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("-");
  assert.equal(Number(await masterKeyboard.inputValue()), Number(masterInitial) - 50);
  await page.keyboard.press("+");
  assert.equal(await masterKeyboard.inputValue(), masterInitial);
  await page.keyboard.press("Control+ArrowDown");
  await page.getByRole("heading", { name: "Periodic table", level: 1 }).waitFor();
  await page.keyboard.press("Control+ArrowDown");
  await page.getByRole("heading", { name: "Molecules", level: 1 }).waitFor();
  await page.keyboard.press("Control+ArrowUp");
  await page.getByRole("heading", { name: "Periodic table", level: 1 }).waitFor();
  await page.keyboard.press("Control+ArrowUp");
  await page.getByRole("heading", { name: "Studio", level: 1 }).waitFor();
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText("PLAYING", { exact: true }).waitFor();
  await page.waitForFunction(() => {
    const canvas = document.querySelector(".spectrum-analyzer");
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((value, index) => index % 4 === 3 && value > 0);
  });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  await page.getByText("READY", { exact: true }).waitFor();
  await page.getByLabel("Play mode").selectOption("melody");
  await page.getByRole("button", { name: "Acid preset" }).click();
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText(/Playing IR peak .* cm⁻¹/).waitFor({ timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  await page.getByRole("button", { name: "New", exact: true }).click();
  assert.equal(await page.getByLabel("Molecule name").inputValue(), "Water");
  assert.equal(await page.getByLabel("Molecular formula").inputValue(), "H2O");
  await page.getByLabel("Play mode").selectOption("melody");
  await page.getByRole("button", { name: "Acid preset" }).click();
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText(/Playing [HO] ·/).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: /Periodic table/ }).click();
  await page.locator(".element.sounding").waitFor({ timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  assert.equal(await page.locator(".element.sounding").count(), 0);
  await page.getByRole("button", { name: /Library/ }).click();
  await page.getByLabel("Search spectra").fill("aceton");
  await page.getByRole("button", { name: /Acetone.*C3H6O/i }).click();
  await page.getByRole("img", { name: "IR spectrum Acetone" }).waitFor();
  await page.getByRole("button", { name: /Studio/ }).first().click();
  const results = await page.evaluate(async () => {
    const { AudioEngine, initialAudioSettings } = await import("/src/audio/audioEngine.js");
    const { randomPatchCables } = await import("/src/audio/patchbay.js");
    const spectrum = await window.kemijski.analyzeSpectrum("nist:aceton.jdx");
    const engine = new AudioEngine();
    const results = {};
    const randomMix = structuredClone(initialAudioSettings);
    randomMix.mode = "modular";
    randomMix.bpm = 300;
    randomMix.sequencer.length = 8;
    randomMix.patchbay.source = "molecule";
    randomMix.patchbay.cables = randomPatchCables("molecule", () => 1);
    randomMix.drums.kick[0] = true;
    results.randomMixChannels = [];
    for (let channel = 0; channel < 3; channel++) {
      randomMix.mixer.channels.forEach((item, index) => { item.level = index === channel ? 1 : 0; });
      const wav = await engine.exportWav({ H: 2, O: 1 }, null, randomMix);
      results.randomMixChannels.push(wav.slice(44).some(Boolean));
    }
    randomMix.mixer.channels.forEach(item => { item.level = 0; });
    results.randomMixSilent = !(await engine.exportWav({ H: 2, O: 1 }, null, randomMix)).slice(44).some(Boolean);
    for (const layer of ["atoms", "peaks", "background"]) {
      const settings = structuredClone(initialAudioSettings);
      settings.duration = 1;
      for (const name of Object.keys(settings.layers)) settings.layers[name].enabled = name === layer;
      settings.fx.distortion.enabled = true;
      let wav;
      try {
        wav = await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, settings);
      } catch (error) {
        throw new Error(`${layer}: ${error.name}: ${error.message}\n${error.stack}`);
      }
      const samples = new DataView(wav.buffer);
      let nonzero = false;
      for (let offset = 44; offset < wav.length; offset += 2) {
        if (samples.getInt16(offset, true) !== 0) { nonzero = true; break; }
      }
      results[layer] = { header: String.fromCharCode(...wav.slice(0, 4)), length: wav.length, nonzero };
    }
    const promise = engine.preview({ symbol: "H", frequency: 261.625565 }, initialAudioSettings);
    engine.stop();
    await promise;
    results.stopCancelsPreview = engine.previewGraph === null;
    const melody = structuredClone(initialAudioSettings);
    melody.mode = "melody";
    melody.bpm = 300;
    melody.layers.atoms.enabled = false;
    melody.layers.background.enabled = false;
    melody.waveform = "sawtooth";
    melody.filter = { enabled: true, type: "lowpass", cutoff: 600, q: 12, slope: -24 };
    const plain = await engine.exportWav({}, spectrum, melody);
    melody.acid = { enabled: true, amount: 0.55, decay: 0.18, accent: 0.45, slide: 0.06 };
    const acid = await engine.exportWav({}, spectrum, melody);
    results.melodyLength = acid.length;
    results.expectedLength = 44 + Math.round(spectrum.peaks.length * 0.1 * 44100) * 4;
    results.melodyNonzero = acid.slice(44).some(value => value !== 0);
    results.acidDifferent = acid.some((value, index) => value !== plain[index]);
    const bass = structuredClone(initialAudioSettings);
    bass.mode = "sequencer";
    bass.bpm = 120;
    bass.sequencer.length = 8;
    bass.waveform = "pulse";
    bass.filter = { enabled: true, type: "lowpass", cutoff: 1200, q: 3, slope: -24 };
    bass.acid.enabled = true;
    bass.synth = { ...bass.synth, pulseWidth: 0.3, subLevel: 0.35, noiseLevel: 0.1,
      lfo: { enabled: true, waveform: "triangle", rate: 0.5, depth: 0.15, target: "filter" } };
    bass.eq = { ...bass.eq, low: 2, mid: -1, high: 1 };
    const bassWav = await engine.exportWav({}, null, bass);
    results.bassWav = { header: String.fromCharCode(...bassWav.slice(0, 4)),
      nonzero: bassWav.slice(44).some(value => value !== 0) };
    const glide = structuredClone(initialAudioSettings);
    glide.mode = "sequencer";
    glide.bpm = 120;
    glide.sequencer.length = 8;
    glide.sequencer.steps = glide.sequencer.steps.map((step, index) =>
      ({ ...step, enabled: index < 8, slide: false }));
    const straightWav = await engine.exportWav({}, null, glide);
    glide.synth.portamento = 0.2;
    const portamentoWav = await engine.exportWav({}, null, glide);
    results.portamentoChangesAudio =
      straightWav.slice(44).some((value, index) => value !== portamentoWav[index + 44]);
    const filtered = structuredClone(glide);
    filtered.synth.portamento = 0;
    filtered.filter = { enabled: true, type: "lowpass", cutoff: 600, q: 2, slope: -24 };
    filtered.synth.filterEnvelope = { enabled: true, amount: 1, attack: 0.01,
      decay: 0.12, sustain: 0.1, release: 0.12 };
    const filterEnvelopeWav = await engine.exportWav({}, null, filtered);
    filtered.synth.filterEnvelope.enabled = false;
    const staticFilterWav = await engine.exportWav({}, null, filtered);
    results.filterEnvelopeChangesAudio =
      filterEnvelopeWav.slice(44).some((value, index) => value !== staticFilterWav[index + 44]);
    const modular = structuredClone(initialAudioSettings);
    modular.mode = "modular";
    modular.bpm = 300;
    modular.sequencer.length = 8;
    modular.synth.subLevel = 0.3;
    modular.synth.noiseLevel = 0.1;
    modular.synth.lfo.enabled = true;
    modular.synth.lfo.depth = 0.15;
    modular.patchbay.cables.push(
      { from: "lfo.cv", to: "vcf.cutoff" },
      { from: "lfo.cv", to: "vco.pitch" },
      { from: "lfo.cv", to: "vca.level" },
      { from: "env.cv", to: "vcf.cutoff" },
      { from: "env.cv", to: "vca.level" },
    );
    const modularWav = await engine.exportWav({}, null, modular);
    results.modularWav = { header: String.fromCharCode(...modularWav.slice(0, 4)),
      nonzero: modularWav.slice(44).some(value => value !== 0) };
    const separateBass = structuredClone(initialAudioSettings);
    separateBass.mode = "modular";
    separateBass.bpm = 300;
    separateBass.sequencer.length = 8;
    separateBass.patchbay.cables = [{ from: "seq.audio", to: "mixer.ch6.in" },
      { from: "mixer.out", to: "output.in" }];
    separateBass.sequencer.steps.forEach(step => { step.slide = false; });
    const bassChannelWav = await engine.exportWav({}, null, separateBass);
    separateBass.sequencer.steps.forEach(step => { step.slide = true; });
    const bassSlideWav = await engine.exportWav({}, null, separateBass);
    results.separateBassSlide = bassSlideWav.slice(44).some((value, index) => value !== bassChannelWav[index + 44]);
    separateBass.mixer.channels[5].level = 0;
    const mutedBassChannelWav = await engine.exportWav({}, null, separateBass);
    results.separateBass = bassChannelWav.slice(44).some(Boolean) && !mutedBassChannelWav.slice(44).some(Boolean);
    const separateDrums = structuredClone(separateBass);
    separateDrums.patchbay.cables = [{ from: "drums.out", to: "mixer.ch5.in" },
      { from: "mixer.out", to: "output.in" }];
    separateDrums.drums.kick[0] = true;
    separateDrums.sequencer.steps.forEach(step => { step.enabled = false; });
    const drumChannelWav = await engine.exportWav({}, null, separateDrums);
    separateDrums.mixer.channels[4].level = 0;
    const mutedDrumChannelWav = await engine.exportWav({}, null, separateDrums);
    results.separateDrums = drumChannelWav.slice(44).some(Boolean) && !mutedDrumChannelWav.slice(44).some(Boolean);
    const cvBase = structuredClone(initialAudioSettings);
    cvBase.mode = "modular";
    cvBase.bpm = 300;
    cvBase.sequencer.length = 8;
    cvBase.waveform = "sawtooth";
    cvBase.synth.lfo.enabled = true;
    cvBase.synth.lfo.rate = 3;
    cvBase.synth.lfo.depth = 0.8;
    cvBase.fx.distortion = { enabled: true, amount: 0.5, mix: 1 };
    const cvPlain = await engine.exportWav({}, null, cvBase);
    const meanDifference = (left, right) => {
      const before = new DataView(left.buffer, left.byteOffset);
      const after = new DataView(right.buffer, right.byteOffset);
      let total = 0;
      for (let offset = 44; offset < right.length; offset += 2) {
        total += Math.abs(before.getInt16(offset, true) - after.getInt16(offset, true));
      }
      return total / ((right.length - 44) / 2);
    };
    const mixed = structuredClone(cvBase);
    mixed.fx.distortion.enabled = false;
    mixed.patchbay.cables = mixed.patchbay.cables.filter(cable =>
      cable.to !== "mixer.in" || cable.from === "vco.out");
    mixed.patchbay.cables.find(cable => cable.from === "vco.out").to = "mixer.ch8.in";
    const mixerPlain = await engine.exportWav({}, null, mixed);
    mixed.mixer.channels[7].level = 0;
    results.mixerFaderSilent = !(await engine.exportWav({}, null, mixed)).slice(44).some(Boolean);
    mixed.mixer.channels[7].level = 1;
    mixed.mixer.gain = 0;
    results.mixerMasterSilent = !(await engine.exportWav({}, null, mixed)).slice(44).some(Boolean);
    mixed.mixer.gain = 1;
    mixed.mixer.channels[7].pan = -1;
    const panned = await engine.exportWav({}, null, mixed);
    const panData = new DataView(panned.buffer, panned.byteOffset);
    let leftSum = 0, rightSum = 0;
    for (let offset = 44; offset < panned.length; offset += 4) {
      leftSum += Math.abs(panData.getInt16(offset, true));
      rightSum += Math.abs(panData.getInt16(offset + 2, true));
    }
    results.mixerPan = { leftSum, rightSum };
    mixed.mixer.channels[7].pan = 0;
    results.mixerCv = {};
    for (const to of ["mixer.ch8.gain", "mixer.ch8.level", "mixer.ch8.pan",
      "mixer.master.gain", "mixer.master.level", "mixer.master.pan",
      "vco.octave", "vco.semitone", "vco.fine", "vco.level"]) {
      const patched = structuredClone(mixed);
      patched.patchbay.cables.push({ from: "lfo.cv", to });
      results.mixerCv[to] = meanDifference(mixerPlain, await engine.exportWav({}, null, patched));
    }
    results.vcaModules = {};
    for (const [module, input, output] of [
      ["vca2", "vca2.in", "vca2.out"], ["vca3", "vca3.in", "vca3.out"],
      ["vcaMixer", "vcaMixer.ch1.in", "vcaMixer.out"],
    ]) {
      const settings = structuredClone(mixed);
      settings.patchbay.cables = [
        { from: "vco.out", to: input }, { from: output, to: "output.in" },
        { from: "seq.pitch", to: "vco.pitch" }, { from: "seq.gate", to: "env.gate" },
      ];
      const audible = await engine.exportWav({}, null, settings);
      if (module === "vcaMixer") settings.modules.vcaMixer.levels[0] = 0;
      else settings.modules[module].level = 0;
      const silent = await engine.exportWav({}, null, settings);
      results.vcaModules[module] = { audible: audible.slice(44).some(Boolean), silent: !silent.slice(44).some(Boolean) };
    }
    const chorusDepth = structuredClone(mixed);
    chorusDepth.fx.chorus.enabled = true;
    chorusDepth.fx.chorus.mix = 1;
    chorusDepth.patchbay.cables.push({ from: "lfo.cv", to: "chorus.depth" });
    const chorusModulated = await engine.exportWav({}, null, chorusDepth);
    chorusDepth.synth.lfo.depth = 0;
    results.chorusDepthCv = meanDifference(chorusModulated, await engine.exportWav({}, null, chorusDepth));
    const eventCv = structuredClone(mixed);
    eventCv.bpm = 120;
    eventCv.synth.lfo.rate = 1.3;
    eventCv.sequencer.steps.forEach((step, index) => {
      step.enabled = index < 8;
      step.accent = true;
      step.slide = true;
    });
    eventCv.filter = { enabled: true, type: "lowpass", cutoff: 900, q: 4, slope: -24 };
    eventCv.acid = { enabled: true, amount: 0.55, decay: 0.25, accent: 0.45, slide: 0.1 };
    eventCv.synth.filterEnvelope = { enabled: true, amount: 0.65,
      attack: 0.05, decay: 0.25, sustain: 0.3, release: 0.1 };
    const eventPlain = await engine.exportWav({}, null, eventCv);
    results.eventCv = {};
    for (const to of ["tempo.bpm", "env.attack", "env.decay", "env.sustain", "env.release",
      "acid.amount", "acid.decay", "acid.accent", "acid.slide", "vcfEnvelope.amount",
      "vcfEnvelope.attack", "vcfEnvelope.decay", "vcfEnvelope.sustain", "vcfEnvelope.release"]) {
      const patched = structuredClone(eventCv);
      patched.patchbay.cables.push({ from: "lfo.cv", to });
      results.eventCv[to] = meanDifference(eventPlain, await engine.exportWav({}, null, patched));
    }
    const portamentoBase = structuredClone(eventCv);
    portamentoBase.sequencer.steps.forEach(step => { step.slide = false; });
    const noPortamento = await engine.exportWav({}, null, portamentoBase);
    portamentoBase.patchbay.cables.push({ from: "lfo.cv", to: "vco.portamento" });
    results.eventCv["vco.portamento"] = meanDifference(noPortamento, await engine.exportWav({}, null, portamentoBase));
    results.additionalControlsCv = {};
    for (const id of ["lfo", "lfo2", "lfo3"]) {
      const base = structuredClone(mixed);
      if (id !== "lfo") base.modules[id] = { enabled: true, waveform: "sine", rate: 2, depth: 0.6 };
      base.patchbay.cables.push({ from: `${id}.cv`, to: "vco.pitch" });
      const plain = await engine.exportWav({}, null, base);
      for (const parameter of ["rate", "depth"]) {
        const patched = structuredClone(base);
        patched.patchbay.cables.push({ from: id === "lfo" ? "env.cv" : "lfo.cv", to: `${id}.${parameter}` });
        results.additionalControlsCv[`${id}.${parameter}`] = meanDifference(plain, await engine.exportWav({}, null, patched));
      }
    }
    const pulseBase = structuredClone(mixed);
    pulseBase.waveform = "pulse";
    const pulsePlain = await engine.exportWav({}, null, pulseBase);
    pulseBase.patchbay.cables.push({ from: "lfo.cv", to: "vco.pulseWidth" });
    results.additionalControlsCv["vco.pulseWidth"] = meanDifference(pulsePlain, await engine.exportWav({}, null, pulseBase));
    const newModules = structuredClone(cvBase);
    newModules.patchbay.cables = [
      { from: "vco2.out", to: "mixer.in" }, { from: "mixer.out", to: "env.in" },
      { from: "env.out", to: "vcf2.in" }, { from: "vcf2.out", to: "vcf3.in" },
      { from: "vcf3.out", to: "vca.in" }, { from: "vca.out", to: "output.in" },
      { from: "seq.pitch", to: "vco2.pitch" }, { from: "seq.gate", to: "env.gate" },
    ];
    newModules.modules.vcf2.cutoff = 800;
    newModules.modules.vcf3.cutoff = 1800;
    newModules.modules.lfo2 = { enabled: true, waveform: "sine", rate: 3, depth: 0.8 };
    newModules.modules.lfo3 = { enabled: true, waveform: "triangle", rate: 4, depth: 0.6 };
    const secondBase = structuredClone(newModules);
    secondBase.modules.vco2.waveform = "pulse";
    const secondPlain = await engine.exportWav({}, null, secondBase);
    for (const parameter of ["octave", "semitone", "fine", "level", "pulseWidth"]) {
      const patched = structuredClone(secondBase);
      patched.patchbay.cables.push({ from: "lfo2.cv", to: `vco2.${parameter}` });
      results.additionalControlsCv[`vco2.${parameter}`] = meanDifference(secondPlain, await engine.exportWav({}, null, patched));
    }
    const newModulesPlain = await engine.exportWav({}, null, newModules);
    results.newModules = {};
    for (const [from, to] of [["lfo2.cv", "vcf2.cutoff"], ["lfo3.cv", "vcf3.resonance"],
      ["lfo3.cv", "vco2.pitch"]]) {
      const patched = structuredClone(newModules);
      patched.patchbay.cables.push({ from, to });
      results.newModules[`${from}>${to}`] = meanDifference(newModulesPlain, await engine.exportWav({}, null, patched));
    }
    const drumOnly = structuredClone(cvBase);
    drumOnly.patchbay.cables = [{ from: "drums.out", to: "output.in" }];
    drumOnly.sequencer.steps.forEach(step => { step.enabled = false; });
    results.drums = {};
    for (const name of Object.keys(drumOnly.drums)) {
      drumOnly.drums[name][0] = true;
      const wav = await engine.exportWav({}, null, drumOnly);
      results.drums[name] = { nonzero: wav.slice(44).some(value => value !== 0), length: wav.length };
      drumOnly.drums[name][0] = false;
    }
    drumOnly.drums.kick[0] = true;
    results.drumAccents = {};
    for (const name of Object.keys(drumOnly.drums)) {
      const settings = structuredClone(drumOnly);
      settings.fx.distortion.enabled = false;
      for (const steps of Object.values(settings.drums)) steps.fill(false);
      settings.drums[name][0] = true;
      const energy = wav => {
        const samples = new DataView(wav.buffer, wav.byteOffset);
        let sum = 0;
        for (let offset = 44; offset < wav.length; offset += 2) sum += Math.abs(samples.getInt16(offset, true));
        return sum;
      };
      settings.drumAccentVolume = 0;
      const normal = energy(await engine.exportWav({}, null, settings));
      settings.drumAccents[0] = true;
      const silent = energy(await engine.exportWav({}, null, settings));
      settings.drumAccentVolume = 2;
      const accented = energy(await engine.exportWav({}, null, settings));
      results.drumAccents[name] = { normal, silent, accented };
    }
    const gatedAccent = structuredClone(drumOnly);
    gatedAccent.fx.distortion.enabled = false;
    gatedAccent.drumAccentVolume = 0;
    gatedAccent.drums.kick.fill(false);
    for (let step = 0; step < 4; step++) gatedAccent.drums.kick[step] = true;
    gatedAccent.sequencer.steps.forEach(step => { step.enabled = false; });
    gatedAccent.sequencer.steps[0].enabled = true;
    const windowHasAudio = (wav, start, end) =>
      wav.slice(44 + Math.round(start * 44100) * 4, 44 + Math.round(end * 44100) * 4).some(Boolean);
    results.accentInputs = {};
    for (const source of ["tempo.clock", "seq.gate", "drums.snare.gate"]) {
      const settings = structuredClone(gatedAccent);
      settings.drums.snare[0] = true;
      settings.patchbay.cables.push({ from: source, to: "drums.accent.in" });
      const wav = await engine.exportWav({}, null, settings);
      results.accentInputs[source] = [windowHasAudio(wav, 0, 0.045),
        windowHasAudio(wav, 0.05, 0.095), windowHasAudio(wav, 0.1, 0.145)];
    }
    const accentGate = structuredClone(cvBase);
    accentGate.fx.distortion.enabled = false;
    accentGate.sequencer.steps.forEach(step => { step.enabled = false; });
    accentGate.drumAccents[4] = true;
    accentGate.patchbay.cables = accentGate.patchbay.cables.filter(cable => cable.from !== "seq.gate");
    accentGate.patchbay.cables.push({ from: "drums.accent.out", to: "env.gate" });
    const accentGateWav = await engine.exportWav({}, null, accentGate);
    results.accentGate = [windowHasAudio(accentGateWav, 0, 0.15), windowHasAudio(accentGateWav, 0.2, 0.3)];
    const gatedBass = structuredClone(drumOnly);
    gatedBass.fx.distortion.enabled = false;
    gatedBass.attack = 0.01;
    gatedBass.release = 0.01;
    gatedBass.sequencer.steps.forEach(step => { step.enabled = true; });
    gatedBass.drums.kick.fill(false);
    gatedBass.drums.kick[0] = true;
    gatedBass.patchbay.cables = [{ from: "seq.audio", to: "mixer.ch2.in" },
      { from: "mixer.out", to: "output.in" }, { from: "drums.gate", to: "seq.gate.in" }];
    const gatedBassWav = await engine.exportWav({}, null, gatedBass);
    const bassSamples = new DataView(gatedBassWav.buffer, gatedBassWav.byteOffset);
    const peak = (start, end) => {
      let value = 0;
      for (let offset = 44 + Math.round(start * 44100) * 4; offset < 44 + Math.round(end * 44100) * 4; offset += 2) {
        value = Math.max(value, Math.abs(bassSamples.getInt16(offset, true)));
      }
      return value;
    };
    results.gatedBass = [peak(0, 0.035), peak(0.06, 0.075), peak(0.12, 0.18)];
    const gatedDrums = structuredClone(drumOnly);
    gatedDrums.fx.distortion.enabled = false;
    gatedDrums.sequencer.steps[0].enabled = true;
    gatedDrums.drums.kick.fill(false);
    gatedDrums.drums.kick[2] = true;
    gatedDrums.patchbay.cables.push({ from: "seq.gate", to: "drums.gate.in" });
    const blockedDrumsWav = await engine.exportWav({}, null, gatedDrums);
    gatedDrums.drums.kick[0] = true;
    const enabledDrumsWav = await engine.exportWav({}, null, gatedDrums);
    results.gatedDrums = [windowHasAudio(blockedDrumsWav, 0, 0.3), windowHasAudio(enabledDrumsWav, 0, 0.3)];
    const individualDrum = structuredClone(drumOnly);
    individualDrum.patchbay.cables = [{ from: "drums.kick.out", to: "output.in" }];
    results.individualDrum = (await engine.exportWav({}, null, individualDrum)).slice(44).some(Boolean);
    individualDrum.drumLevels.kick = 0;
    results.individualDrumMuted = !(await engine.exportWav({}, null, individualDrum)).slice(44).some(Boolean);
    results.individualDrumCv = {};
    for (const name of Object.keys(drumOnly.drums)) {
      const settings = structuredClone(drumOnly);
      for (const steps of Object.values(settings.drums)) steps.fill(false);
      settings.drums[name][0] = true;
      settings.drumLevels[name] = 0;
      settings.patchbay.cables = [{ from: `drums.${name}.out`, to: "output.in" }];
      settings.synth.lfo = { enabled: true, waveform: "sine", rate: 10, depth: 1, target: "filter" };
      const plain = await engine.exportWav({}, null, settings);
      settings.patchbay.cables.push({ from: "lfo.cv", to: `drums.${name}.level` });
      const patched = await engine.exportWav({}, null, settings);
      results.individualDrumCv[name] = { silent: !plain.slice(44).some(Boolean), audible: patched.slice(44).some(Boolean) };
    }
    const lateDrum = structuredClone(drumOnly);
    lateDrum.drums.kick[0] = false;
    lateDrum.drums.kick[8] = true;
    const lateWav = await engine.exportWav({}, null, lateDrum);
    const earlyWav = await engine.exportWav({}, null, drumOnly);
    results.drumTiming = {
      early: earlyWav.slice(44, 44 + 44100 * 4 * 0.1).some(value => value !== 0),
      late: lateWav.slice(44, 44 + 44100 * 4 * 0.1).some(value => value !== 0),
      later: lateWav.slice(44 + 44100 * 4 * 0.4).some(value => value !== 0),
    };
    const drumGate = structuredClone(cvBase);
    drumGate.sequencer.steps.forEach(step => { step.enabled = false; });
    drumGate.drums.kick[0] = true;
    drumGate.patchbay.cables = drumGate.patchbay.cables.filter(cable => cable.from !== "seq.gate");
    drumGate.patchbay.cables.push({ from: "drums.kick.gate", to: "env.gate" });
    results.drumGate = (await engine.exportWav({}, null, drumGate)).slice(44).some(value => value !== 0);
    const drumMasterGate = structuredClone(drumGate);
    drumMasterGate.patchbay.cables = drumMasterGate.patchbay.cables.map(cable =>
      cable.from === "drums.kick.gate" ? { ...cable, from: "drums.gate" } : cable);
    results.drumMasterGate = (await engine.exportWav({}, null, drumMasterGate)).slice(44).some(Boolean);
    const denseDrums = structuredClone(drumOnly);
    Object.values(denseDrums.drums).forEach(steps => steps.fill(true));
    results.denseDrums = (await engine.exportWav({}, null, denseDrums)).slice(44).some(value => value !== 0);
    results.effectCv = {};
    for (const from of ["lfo.cv", "env.cv"]) {
      for (const to of ["eq.low", "eq.mid", "eq.high", "distortion.drive"]) {
        const patched = structuredClone(cvBase);
        patched.patchbay.cables.push({ from, to });
        const rendered = await engine.exportWav({}, null, patched);
        results.effectCv[`${from}>${to}`] = meanDifference(cvPlain, rendered);
      }
    }
    const inactiveCv = structuredClone(cvBase);
    inactiveCv.synth.lfo.depth = 0;
    const inactivePlain = await engine.exportWav({}, null, inactiveCv);
    inactiveCv.patchbay.cables.push({ from: "lfo.cv", to: "eq.low" },
      { from: "lfo.cv", to: "distortion.drive" });
    const inactivePatched = await engine.exportWav({}, null, inactiveCv);
    results.inactiveCvDifference = meanDifference(inactivePlain, inactivePatched);
    const disabledDistortion = structuredClone(cvBase);
    disabledDistortion.fx.distortion.enabled = false;
    const disabledPlain = await engine.exportWav({}, null, disabledDistortion);
    disabledDistortion.patchbay.cables.push({ from: "env.cv", to: "distortion.drive" });
    const disabledPatched = await engine.exportWav({}, null, disabledDistortion);
    results.disabledDistortionDifference = meanDifference(disabledPlain, disabledPatched);
    const combinedCv = structuredClone(cvBase);
    combinedCv.patchbay.cables.push({ from: "lfo.cv", to: "eq.mid" },
      { from: "env.cv", to: "eq.mid" });
    results.combinedCvDifference = meanDifference(cvPlain, await engine.exportWav({}, null, combinedCv));
    const filterCv = structuredClone(cvBase);
    filterCv.filter = { enabled: true, type: "lowpass", cutoff: 900, q: 8, slope: -24 };
    const filterPlain = await engine.exportWav({}, null, filterCv);
    results.additionalCv = {};
    for (const from of ["lfo.cv", "env.cv"]) {
      for (const [to, base, plain] of [
        ["vcf.resonance", filterCv, filterPlain], ["output.level", cvBase, cvPlain],
      ]) {
        const patched = structuredClone(base);
        patched.patchbay.cables.push({ from, to });
        results.additionalCv[`${from}>${to}`] = meanDifference(plain, await engine.exportWav({}, null, patched));
      }
    }
    const mutedMasterCv = structuredClone(cvBase);
    mutedMasterCv.muted = true;
    mutedMasterCv.patchbay.cables.push({ from: "lfo.cv", to: "output.level" },
      { from: "env.cv", to: "output.level" });
    results.mutedMasterCvSilent = !(await engine.exportWav({}, null, mutedMasterCv)).slice(44)
      .some(value => value !== 0);
    results.boundedCv = {};
    results.inactiveBoundedCv = {};
    for (const [effect, destinations] of [
      ["eq", ["eq.lowFrequency", "eq.highFrequency"]],
      ["distortion", ["distortion.mix"]],
      ["chorus", ["chorus.rate", "chorus.mix"]],
      ["phaser", ["phaser.rate", "phaser.mix"]],
      ["delay", ["delay.time", "delay.feedback", "delay.mix"]],
      ["reverb", ["reverb.room", "reverb.mix"]],
      ["gate", ["gate.depth"]],
    ]) {
      const base = structuredClone(cvBase);
      base.fx.distortion.enabled = effect === "distortion";
      if (effect !== "eq") base.fx[effect].enabled = true;
      if (effect !== "eq" && effect !== "gate") base.fx[effect].mix = 0.65;
      base.fx.delay.time = 0.08;
      base.fx.delay.feedback = 0.6;
      base.fx.gate.depth = 0.5;
      const baseline = await engine.exportWav({}, null, base);
      const inactiveBase = structuredClone(base);
      inactiveBase.synth.lfo.depth = 0;
      const inactiveBaseline = await engine.exportWav({}, null, inactiveBase);
      for (const to of destinations) {
        for (const from of ["lfo.cv", "env.cv"]) {
          const patched = structuredClone(base);
          patched.patchbay.cables.push({ from, to });
          results.boundedCv[`${from}>${to}`] =
            meanDifference(baseline, await engine.exportWav({}, null, patched));
        }
        const inactive = structuredClone(inactiveBase);
        inactive.patchbay.cables.push({ from: "lfo.cv", to });
        results.inactiveBoundedCv[to] =
          meanDifference(inactiveBaseline, await engine.exportWav({}, null, inactive));
      }
    }
    results.disabledEffectCv = {};
    for (const effect of ["distortion", "chorus", "phaser", "delay", "reverb"]) {
      const base = structuredClone(cvBase);
      base.fx.distortion.enabled = false;
      const baseline = await engine.exportWav({}, null, base);
      base.patchbay.cables.push({ from: "env.cv", to: `${effect}.mix` });
      results.disabledEffectCv[effect] = meanDifference(baseline, await engine.exportWav({}, null, base));
    }
    const lfoRate = structuredClone(cvBase);
    lfoRate.patchbay.cables.push({ from: "lfo.cv", to: "vco.pitch" });
    const unmodulatedRate = await engine.exportWav({}, null, lfoRate);
    lfoRate.patchbay.cables.push({ from: "env.cv", to: "lfo.rate" });
    results.lfoRateDifference = meanDifference(unmodulatedRate, await engine.exportWav({}, null, lfoRate));
    const envelopeBase = structuredClone(cvBase);
    envelopeBase.bpm = 120;
    envelopeBase.attack = 0.01;
    envelopeBase.decay = 0.02;
    envelopeBase.sustain = 0.35;
    envelopeBase.release = 0.2;
    const plainEnvelope = await engine.exportWav({}, null, envelopeBase);
    results.envelopeCv = {};
    for (const parameter of ["attack", "decay", "sustain", "release"]) {
      const patched = structuredClone(envelopeBase);
      patched.patchbay.cables.push({ from: "env.cv", to: `env.${parameter}` });
      results.envelopeCv[parameter] =
        meanDifference(plainEnvelope, await engine.exportWav({}, null, patched));
    }
    const tunedModular = structuredClone(modular);
    tunedModular.synth.vco.octave = 1;
    const tunedWav = await engine.exportWav({}, null, tunedModular);
    results.vcoTuneChangesAudio =
      tunedWav.slice(44).some((value, index) => value !== modularWav[index + 44]);
    const mutedVca = structuredClone(modular);
    mutedVca.synth.vca.level = 0;
    const mutedVcaWav = await engine.exportWav({}, null, mutedVca);
    results.vcaLevelMutesOutput = !mutedVcaWav.slice(44).some(value => value !== 0);
    const moleculeModular = structuredClone(modular);
    moleculeModular.patchbay.source = "molecule";
    moleculeModular.filter.enabled = true;
    moleculeModular.filter.cutoff = 1600;
    const moleculeWav = await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, moleculeModular);
    results.moleculeModularWav = { header: String.fromCharCode(...moleculeWav.slice(0, 4)),
      nonzero: moleculeWav.slice(44).some(value => value !== 0) };
    results.moleculeLayerPanning = {};
    results.moleculeLayerCv = {};
    for (const layer of ["atoms", "peaks", "background"]) {
      const settings = structuredClone(initialAudioSettings);
      settings.mode = "modular";
      settings.bpm = 300;
      settings.sequencer.length = 8;
      settings.patchbay.source = "molecule";
      settings.patchbay.cables = settings.patchbay.cables.filter(cable =>
        !cable.from.startsWith("molecule.") || cable.from === `molecule.${layer}.out`);
      results.moleculeLayerPanning[layer] = [];
      for (const pan of [-1, 1]) {
        settings.layers[layer].pan = pan;
        const wav = await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, settings);
        const samples = new DataView(wav.buffer, wav.byteOffset);
        let left = 0, right = 0;
        for (let offset = 44; offset < wav.length; offset += 4) {
          left += Math.abs(samples.getInt16(offset, true));
          right += Math.abs(samples.getInt16(offset + 2, true));
        }
        results.moleculeLayerPanning[layer].push({ left, right });
      }
      settings.layers[layer].pan = 0;
      settings.synth.lfo = { enabled: true, waveform: "sine", rate: 3, depth: 0.8, target: "filter" };
      const plain = await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, settings);
      for (const parameter of ["volume", "pan"]) {
        const patched = structuredClone(settings);
        patched.patchbay.cables.push({ from: "lfo.cv", to: `molecule.${layer}.${parameter}` });
        results.moleculeLayerCv[`${layer}.${parameter}`] = meanDifference(plain,
          await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, patched));
      }
    }
    const bothSource = structuredClone(modular);
    bothSource.patchbay.source = "both";
    const bothWav = await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, bothSource);
    results.bothSourceWav = { header: String.fromCharCode(...bothWav.slice(0, 4)),
      nonzero: bothWav.slice(44).some(value => value !== 0),
      differsFromVco: bothWav.slice(44).some((value, index) => value !== modularWav[index + 44]) };
    const moleculeOnly = structuredClone(modular);
    moleculeOnly.patchbay.source = "molecule";
    const moleculeOnlyWav = await engine.exportWav({ C: 3, H: 6, O: 1 }, spectrum, moleculeOnly);
    results.bothSourceWav.differsFromMolecule =
      bothWav.slice(44).some((value, index) => value !== moleculeOnlyWav[index + 44]);
    const disconnectedPatch = structuredClone(modular);
    disconnectedPatch.patchbay.cables = disconnectedPatch.patchbay.cables
      .filter(cable => cable.to !== "env.gate");
    const clockPatch = structuredClone(initialAudioSettings);
    clockPatch.mode = "modular";
    clockPatch.bpm = 150;
    clockPatch.sequencer.length = 8;
    clockPatch.attack = 0.01;
    clockPatch.decay = 0.01;
    clockPatch.sustain = 0.9;
    clockPatch.release = 0.01;
    clockPatch.patchbay.cables = clockPatch.patchbay.cables.filter(cable => cable.to !== "env.gate");
    clockPatch.patchbay.cables.push({ from: "tempo.clock", to: "env.gate" });
    const clockWav = await engine.exportWav({}, null, clockPatch);
    const clockSamples = new DataView(clockWav.buffer, clockWav.byteOffset);
    const clockRms = (start, end) => {
      let sum = 0;
      let count = 0;
      for (let frame = Math.floor(start * 44100); frame < Math.floor(end * 44100); frame++) {
        const value = clockSamples.getInt16(44 + frame * 4, true) / 32768;
        sum += value * value;
        count++;
      }
      return Math.sqrt(sum / count);
    };
    results.clockPulses = Array.from({ length: 4 }, (_, index) =>
      [clockRms(index * 0.1 + 0.02, index * 0.1 + 0.04),
        clockRms(index * 0.1 + 0.08, index * 0.1 + 0.095)]);
    try {
      await engine.exportWav({}, null, disconnectedPatch);
      results.disconnectedPatchRejected = false;
    } catch (error) {
      results.disconnectedPatchRejected = /a gate \(SEQ, TEMPO or drums\)/.test(error.message);
    }
    const silentBass = structuredClone(bass);
    silentBass.sequencer.steps = silentBass.sequencer.steps.map(step => ({ ...step, enabled: false }));
    try {
      await engine.exportWav({}, null, silentBass);
      results.silentBassRejected = false;
    } catch (error) {
      results.silentBassRejected = /sequencer step/.test(error.message);
    }
    const playing = structuredClone(initialAudioSettings);
    playing.mode = "melody";
    playing.bpm = 0;
    const heard = [];
    await engine.play({ H: 2, O: 1 }, null, playing, note => heard.push(note.symbol));
    await new Promise(resolve => setTimeout(resolve, 350));
    results.zeroBpmNotes = heard.length;
    playing.bpm = 300;
    engine.update(playing);
    await new Promise(resolve => setTimeout(resolve, 900));
    results.loopNotes = heard;
    playing.bpm = 0;
    engine.update(playing);
    await new Promise(resolve => setTimeout(resolve, 200));
    const stoppedAt = heard.length;
    await new Promise(resolve => setTimeout(resolve, 350));
    results.noMoreNotesAtZero = heard.length === stoppedAt;
    engine.stop();
    const bassLoop = structuredClone(initialAudioSettings);
    bassLoop.mode = "sequencer";
    bassLoop.bpm = 300;
    bassLoop.sequencer.length = 2;
    bassLoop.sequencer.steps[0] = { enabled: true, note: 0, accent: false, slide: false };
    bassLoop.sequencer.steps[1] = { enabled: true, note: 7, accent: false, slide: false };
    bassLoop.sequencer.steps[2] = { enabled: true, note: 12, accent: false, slide: false };
    const bassSteps = [];
    await engine.play({}, null, bassLoop, note => bassSteps.push(note.step));
    await new Promise(resolve => setTimeout(resolve, 900));
    engine.stop();
    results.sequencerSteps = bassSteps;
    await engine.play({}, null, mixed);
    await new Promise(resolve => setTimeout(resolve, 300));
    results.liveMixerLevels = engine.mixerLevels();
    engine.stop();
    await engine.play({}, null, drumOnly);
    await new Promise(resolve => setTimeout(resolve, 150));
    results.drumPlayback = !!engine.graph;
    engine.stop();
    return results;
  });
  for (const layer of ["atoms", "peaks", "background"]) {
    assert.equal(results[layer].header, "RIFF");
    assert.equal(results[layer].length, 44 + 44100 * 2 * 2);
    assert.ok(results[layer].nonzero, `${layer} silent`);
  }
  assert.ok(results.stopCancelsPreview);
  assert.equal(results.melodyLength, results.expectedLength);
  assert.ok(results.melodyNonzero);
  assert.ok(results.acidDifferent);
  assert.equal(results.bassWav.header, "RIFF");
  assert.ok(results.bassWav.nonzero);
  assert.ok(results.portamentoChangesAudio);
  assert.ok(results.filterEnvelopeChangesAudio);
  assert.equal(results.modularWav.header, "RIFF");
  assert.ok(results.modularWav.nonzero);
  assert.ok(results.separateBass);
  assert.ok(results.separateBassSlide);
  assert.ok(results.separateDrums);
  assert.ok(results.mixerFaderSilent);
  assert.ok(results.mixerMasterSilent);
  assert.ok(results.mixerPan.leftSum > 0 && results.mixerPan.rightSum < results.mixerPan.leftSum * 0.01);
  for (const [target, difference] of Object.entries(results.mixerCv)) {
    assert.ok(difference > 1, `${target}: ${difference}`);
  }
  for (const [module, result] of Object.entries(results.vcaModules)) {
    assert.ok(result.audible && result.silent, `${module}: audio routing and level control`);
  }
  assert.ok(results.chorusDepthCv > 1, `Chorus depth CV: ${results.chorusDepthCv}`);
  for (const [target, difference] of Object.entries(results.eventCv)) {
    assert.ok(difference > 1, `${target}: ${difference}`);
  }
  for (const [target, difference] of Object.entries(results.additionalControlsCv)) {
    assert.ok(difference > 1, `${target}: ${difference}`);
  }
  assert.ok(results.individualDrum && results.individualDrumMuted);
  for (const [name, result] of Object.entries(results.individualDrumCv)) {
    assert.ok(result.silent && result.audible, `${name} individual output and volume CV`);
  }
  assert.ok(results.liveMixerLevels.channels[7] > 0, "Mixer channel meter");
  assert.ok(results.liveMixerLevels.master > 0, "Mixer master meter");
  for (const [connection, difference] of Object.entries(results.newModules)) {
    assert.ok(difference > 1, `${connection}: ${difference}`);
  }
  assert.deepEqual(results.randomMixChannels, [true, true, true]);
  assert.ok(results.randomMixSilent);
  for (const [name, result] of Object.entries(results.drums)) {
    assert.ok(result.nonzero, `${name} output`);
    assert.equal(result.length, 44 + 44100 * 2 * 2 * 0.8, `${name} duration`);
  }
  for (const [name, result] of Object.entries(results.drumAccents)) {
    assert.ok(result.normal > 0 && result.silent < result.normal * 0.01 &&
      result.accented > result.normal * 1.5, `${name} accent volume: ${JSON.stringify(result)}`);
  }
  assert.deepEqual(results.accentInputs["tempo.clock"], [false, false, false]);
  assert.deepEqual(results.accentInputs["seq.gate"], [false, false, true]);
  assert.deepEqual(results.accentInputs["drums.snare.gate"], [false, true, true]);
  assert.deepEqual(results.accentGate, [false, true]);
  assert.ok(results.gatedBass[0] > 1000 && results.gatedBass.slice(1).every(value => value < results.gatedBass[0] * 0.01),
    `Bass master gate: ${JSON.stringify(results.gatedBass)}`);
  assert.deepEqual(results.gatedDrums, [false, true]);
  assert.ok(results.drumMasterGate);
  assert.ok(results.drumPlayback);
  assert.deepEqual(results.drumTiming, { early: true, late: false, later: true });
  assert.ok(results.drumGate);
  assert.ok(results.denseDrums);
  for (const [layer, [pannedLeft, pannedRight]] of Object.entries(results.moleculeLayerPanning)) {
    assert.ok(pannedLeft.left > 0 && pannedLeft.right < pannedLeft.left * 0.01, `${layer} left`);
    assert.ok(pannedRight.right > 0 && pannedRight.left < pannedRight.right * 0.01, `${layer} right`);
  }
  for (const [target, difference] of Object.entries(results.moleculeLayerCv)) {
    assert.ok(difference > 1, `${target}: ${difference}`);
  }
  for (const [connection, meanDifference] of Object.entries(results.effectCv)) {
    assert.ok(meanDifference > 1, `${connection}: ${meanDifference}`);
  }
  assert.ok(results.inactiveCvDifference < 1, `Inactive CV: ${results.inactiveCvDifference}`);
  assert.ok(results.disabledDistortionDifference < 1, `Disabled distortion: ${results.disabledDistortionDifference}`);
  assert.ok(results.combinedCvDifference > 1, `Combined CV: ${results.combinedCvDifference}`);
  for (const [connection, difference] of Object.entries(results.additionalCv)) {
    assert.ok(difference > 1, `${connection}: ${difference}`);
  }
  assert.ok(results.mutedMasterCvSilent);
  for (const [connection, difference] of Object.entries(results.boundedCv)) {
    assert.ok(difference > 1, `${connection}: ${difference}`);
  }
  for (const [target, difference] of Object.entries(results.inactiveBoundedCv)) {
    assert.ok(difference < 1, `Inactive ${target}: ${difference}`);
  }
  for (const [effect, difference] of Object.entries(results.disabledEffectCv)) {
    assert.ok(difference < 1, `Disabled ${effect}: ${difference}`);
  }
  assert.ok(results.lfoRateDifference > 1, `LFO rate: ${results.lfoRateDifference}`);
  for (const [parameter, difference] of Object.entries(results.envelopeCv)) {
    assert.ok(difference > 1, `Envelope ${parameter}: ${difference}`);
  }
  assert.ok(results.vcoTuneChangesAudio);
  assert.ok(results.vcaLevelMutesOutput);
  assert.equal(results.moleculeModularWav.header, "RIFF");
  assert.ok(results.moleculeModularWav.nonzero);
  assert.equal(results.bothSourceWav.header, "RIFF");
  assert.ok(results.bothSourceWav.nonzero);
  assert.ok(results.bothSourceWav.differsFromVco);
  assert.ok(results.bothSourceWav.differsFromMolecule);
  for (const [on, off] of results.clockPulses) {
    assert.ok(on > 0.001 && off < on * 0.05, `Clock pulse on=${on}, off=${off}`);
  }
  assert.ok(results.disconnectedPatchRejected);
  assert.ok(results.silentBassRejected);
  assert.equal(results.zeroBpmNotes, 0);
  assert.ok(results.loopNotes.length >= 4, JSON.stringify(results.loopNotes));
  assert.deepEqual(results.loopNotes.slice(0, 4), ["H", "H", "O", "H"]);
  assert.ok(results.noMoreNotesAtZero);
  assert.ok(results.sequencerSteps.length >= 4, JSON.stringify(results.sequencerSteps));
  assert.ok(results.sequencerSteps.slice(0, 4).every((step, index, steps) =>
    (step === 0 || step === 1) && (index === 0 || step !== steps[index - 1])));
  const projectPath = path.join(temporary, "project.json");
  const wavPath = path.join(temporary, "output.wav");
  const patchPath = path.join(temporary, "patch.json");
  await app.evaluate(({ dialog }, paths) => {
    dialog.showSaveDialog = async (_window, options) => ({
      canceled: false, filePath: options.defaultPath.endsWith(".wav") ? paths.wav :
        options.defaultPath === "patch-cables.json" ? paths.patch : paths.project,
    });
    dialog.showOpenDialog = async (_window, options) => ({
      canceled: false, filePaths: [options.title === "Load cable pattern" ? paths.patch : paths.project],
    });
  }, { project: projectPath, wav: wavPath, patch: patchPath });
  await page.getByLabel("Play mode").selectOption("melody");
  await page.keyboard.press("Control+s");
  await page.getByText("Project saved.").waitFor();
  await page.keyboard.press("Control+n");
  await page.getByText("New project.").waitFor();
  await page.keyboard.press("Control+o");
  await page.getByText("Spectrum loaded: Acetone.").waitFor();
  await page.keyboard.press("Control+f");
  await page.getByRole("button", { name: /Exit fullscreen/ }).waitFor();
  await page.waitForFunction(() => window.kemijski.isFullscreen());
  await page.getByRole("button", { name: /Exit fullscreen/ }).click();
  await page.getByRole("button", { name: /Fullscreen/ }).waitFor();
  await page.waitForFunction(() => window.kemijski.isFullscreen().then(value => !value));
  await page.getByRole("button", { name: "Save project" }).click();
  await page.getByText("Project saved.").waitFor();
  const project = JSON.parse(await readFile(projectPath, "utf8"));
  assert.equal(project.formula, "C3H6O");
  assert.equal(project.spectrumId, "nist:aceton.jdx");
  assert.equal(project.audio.mode, "melody");
  assert.equal(project.audio.acid.enabled, true);
  for (const mode of ["spectrum", "melody", "sequencer"]) {
    await page.getByLabel("Play mode").selectOption(mode);
    await page.getByRole("heading", { name: "Module rack" }).waitFor();
    assert.equal(await page.locator(".patch-cable-hit").count(), 0);
    for (const id of ["atoms", "adsr", "vco", "vcf", "tempo", "acid"]) {
      const panel = page.locator(`[data-rack-id="${id}"]`);
      assert.equal(await panel.locator(":scope > .rack-module-header").count(), 1, `${mode}: ${id} header`);
      assert.equal(await panel.locator(".rack-info-tooltip").count(), 1, `${mode}: ${id} description`);
    }
    const keyboardMove = await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("chem-music-studio-rack-layout"));
      const visible = new Set([...document.querySelectorAll("[data-rack-id]")].map(node => node.dataset.rackId));
      const row = saved.rows.map(items => items.filter(id => visible.has(id))).find(items => items.length > 1);
      return row.slice(0, 2);
    });
    const beforeKeyboardMove = await readRackLayout();
    await page.locator(`[data-rack-id="${keyboardMove[0]}"] .rack-drag-handle`).focus();
    await page.keyboard.press("ArrowRight");
    const afterKeyboardMove = await readRackLayout();
    assert.notDeepEqual(afterKeyboardMove.rows, beforeKeyboardMove.rows);
    await page.getByRole("button", { name: "Reset layout" }).click();
  }
  await page.getByRole("button", { name: "Mother-32-inspired preset" }).click();
  assert.equal(await page.locator(".sequencer-step").count(), 32);
  const octaveKnob = page.getByLabel("Octave");
  await octaveKnob.dblclick();
  await octaveKnob.focus();
  await octaveKnob.press("ArrowRight");
  await page.getByText("+1 oct", { exact: true }).waitFor();
  await octaveKnob.dblclick();
  await page.getByText("0 oct", { exact: true }).waitFor();
  const portamentoKnob = page.getByLabel("Portamento");
  await portamentoKnob.dblclick();
  await portamentoKnob.focus();
  await portamentoKnob.press("ArrowRight");
  assert.equal(await portamentoKnob.inputValue(), "20");
  await portamentoKnob.dblclick();
  assert.equal(await portamentoKnob.inputValue(), "0");
  await page.getByLabel("VCF envelope enabled").check();
  assert.equal(await page.getByLabel("VCF envelope enabled").isChecked(), true);
  const layerVolumeKnob = page.getByLabel("Atomic layer volume");
  await layerVolumeKnob.dblclick();
  await layerVolumeKnob.focus();
  await layerVolumeKnob.press("ArrowRight");
  assert.equal(await layerVolumeKnob.inputValue(), "710");
  await layerVolumeKnob.dblclick();
  assert.equal(await layerVolumeKnob.inputValue(), "700");
  const masterKnob = page.getByLabel("Master Volume");
  await masterKnob.focus();
  await masterKnob.press("ArrowLeft");
  assert.equal(await masterKnob.inputValue(), "990");
  await masterKnob.dblclick();
  assert.equal(await masterKnob.inputValue(), "1000");
  const masterLow = page.getByLabel("Master EQ low");
  const defaultLowPosition = await masterLow.inputValue();
  await masterLow.focus();
  await masterLow.press("ArrowRight");
  assert.notEqual(await masterLow.inputValue(), defaultLowPosition);
  await masterLow.dblclick();
  assert.equal(await masterLow.inputValue(), await page.getByLabel("Low", { exact: true }).inputValue());
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText(/Step \d+ · /).waitFor({ timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByText("Spectrum loaded: Acetone.").waitFor();
  await page.keyboard.press("Control+e");
  await page.getByText("WAV exported.").waitFor({ timeout: 60000 });
  assert.equal((await readFile(wavPath)).subarray(0, 4).toString(), "RIFF");
  await page.getByLabel("Play mode").selectOption("modular");
  await page.getByRole("heading", { name: "Patchbay" }).waitFor();
  await page.getByLabel("Patch pattern").selectOption("acid-303");
  await page.getByLabel("Modular source").selectOption("vco");
  assert.equal(await page.locator(".mixer-strip").count(), 9);
  assert.equal(await page.getByLabel("Channel 8 level", { exact: true }).inputValue(), "1");
  assert.equal(await page.getByRole("heading", { name: "8-channel mixer" }).count(), 1);
  assert.equal(await page.locator(".patch-cable-list").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Remove all cables" }).count(), 0);
  assert.equal(await page.locator(".drum-step").count(), 80);
  assert.equal(await page.locator("[data-rack-id]").count(), 33);
  for (const module of await page.locator("[data-rack-id]").all()) {
    const header = module.locator(":scope > .rack-module-header");
    const id = await module.getAttribute("data-rack-id");
    assert.equal(await header.count(), 1, `${id}: module header`);
    assert.ok(await header.locator(".eyebrow").isVisible() && (await header.locator(".eyebrow").innerText()).trim(),
      `${id}: visible description`);
    assert.ok(await header.getByRole("heading", { level: 2 }).isVisible() &&
      (await header.getByRole("heading", { level: 2 }).innerText()).trim(), `${id}: visible title`);
    assert.equal(await header.getByRole("button", { name: /^Move .* module$/ }).count(), 1, `${id}: move handle`);
    assert.equal(await header.locator(".rack-info-button").count(), 1, `${id}: info button`);
    assert.ok((await header.locator('[role="tooltip"]').textContent()).trim(), `${id}: info description`);
  }
  const originalViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  for (const width of [850, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: originalViewport.height });
    await page.waitForFunction(() => {
      const rack = document.querySelector(".patch-rack-controls");
      const style = getComputedStyle(rack);
      const gap = parseFloat(style.columnGap) || 0;
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const minimumWidth = parseFloat(style.getPropertyValue("--rack-column-min-width"));
      const expected = Math.max(1, Math.floor((rack.clientWidth - padding + gap) / (minimumWidth + gap)));
      return style.gridTemplateColumns.trim().split(/\s+/).length === expected;
    });
    const overflowingHeaders = await page.evaluate(() =>
      [...document.querySelectorAll("[data-rack-id]")].filter(module => {
        const header = module.querySelector(":scope > .rack-module-header");
        const title = header.querySelector(".rack-module-title").getBoundingClientRect();
        const info = header.querySelector(".rack-info-button").getBoundingClientRect();
        const button = header.querySelector(".rack-drag-handle").getBoundingClientRect();
        const bounds = header.getBoundingClientRect();
        return title.left < bounds.left - 1 || title.right > info.left + 1 ||
          info.right > button.left + 1 || button.left - info.right > 8 || button.right > bounds.right + 1;
      }).map(module => module.dataset.rackId));
    assert.deepEqual(overflowingHeaders, [], `Module headers should fit at ${width}px`);
    const caption = await page.locator(".patch-module-adsr .adsr-caption").evaluate(element => {
      const rect = element.getBoundingClientRect();
      const heading = element.closest(".card-heading").getBoundingClientRect();
      return { offset: Math.abs((rect.left + rect.right - heading.left - heading.right) / 2),
        fontSize: getComputedStyle(element).fontSize, fits: rect.left >= heading.left && rect.right <= heading.right };
    });
    assert.ok(caption.offset < 1 && caption.fits && caption.fontSize === "9px", `ADSR caption at ${width}px`);
    const unevenRows = await page.evaluate(() => {
        const modules = [...document.querySelectorAll("[data-rack-id]")].map(element => ({
          name: element.className, top: element.getBoundingClientRect().top,
          bottom: element.getBoundingClientRect().bottom,
        }));
        return modules.filter(module => modules.some(other =>
          Math.abs(other.top - module.top) < 1 && Math.abs(other.bottom - module.bottom) > 1));
    });
    assert.deepEqual(unevenRows, [], `Modules in each row should have equal height at ${width}px`);
    const misplacedJacks = await page.evaluate(() =>
      [...document.querySelectorAll(".patch-module, .patch-mix-engine .layer-card")].filter(panel => {
        const jacks = [...panel.children].find(child => child.classList.contains("rack-jacks"));
        return jacks && Math.abs(jacks.getBoundingClientRect().bottom -
          (panel.getBoundingClientRect().bottom - parseFloat(getComputedStyle(panel).paddingBottom) -
            parseFloat(getComputedStyle(panel).borderBottomWidth))) > 1;
      }).map(panel => {
        const jacks = [...panel.children].find(child => child.classList.contains("rack-jacks"));
        return { name: panel.className, zoom: getComputedStyle(document.querySelector(".patchbay-board")).zoom,
          jackBottom: jacks.getBoundingClientRect().bottom, panelBottom: panel.getBoundingClientRect().bottom,
          padding: getComputedStyle(panel).paddingBottom, border: getComputedStyle(panel).borderBottomWidth };
      }));
    assert.deepEqual(misplacedJacks, [], `Jacks should be at panel bottoms at ${width}px`);
    const mixerLayout = await page.evaluate(() => {
      const scroller = document.querySelector(".mixer-scroll");
      const strip = document.querySelector(".mixer-strips");
      const outer = scroller.getBoundingClientRect();
      const inner = strip.getBoundingClientRect();
      return { overflow: scroller.scrollWidth > scroller.clientWidth,
        left: inner.left - outer.left, right: outer.right - inner.right,
        bottomJacks: [...strip.children].every(channel => {
          const jacks = channel.querySelector(".mixer-strip-jacks").getBoundingClientRect();
          const rect = channel.getBoundingClientRect();
          const style = getComputedStyle(channel);
          return Math.abs(jacks.bottom - (rect.bottom - parseFloat(style.paddingBottom) -
            parseFloat(style.borderBottomWidth))) < 1;
        }), labelsFit: [...strip.querySelectorAll(".patch-port-row span")].every(label => {
          const rect = label.getBoundingClientRect();
          const channel = label.closest(".mixer-strip").getBoundingClientRect();
          return rect.left >= channel.left && rect.right <= channel.right;
        }) };
    });
    assert.ok(!mixerLayout.overflow, `Mixer should fit without horizontal scrolling at ${width}px`);
    assert.ok(Math.abs(mixerLayout.left - mixerLayout.right) < 1, `Mixer should be centered at ${width}px`);
    assert.ok(mixerLayout.bottomJacks, `Mixer jacks should be at the bottom at ${width}px`);
    assert.ok(mixerLayout.labelsFit, `Mixer jack labels should fit their channels at ${width}px`);
  }
  await page.setViewportSize(originalViewport);
  for (const [module, ports] of [["vca2", ["in", "out", "level"]],
    ["vca3", ["in", "out", "level"]],
    ["vcaMixer", ["ch1.in", "ch1.level", "ch2.in", "ch2.level", "ch3.in", "ch3.level", "ch4.in", "ch4.level", "out"]]]) {
    for (const port of ports) assert.equal(await page.locator(`[data-port="${module}.${port}"]`).count(), 1);
  }
  for (const name of ["kick", "snare", "closedHat", "openHat"]) {
    assert.equal(await page.locator(`[data-port="drums.${name}.out"]`).count(), 1);
    assert.equal(await page.locator(`[data-port="drums.${name}.level"]`).count(), 1);
  }
  for (const [layer, label] of [["Atomic layer", "MOLECULE Atoms out output"],
    ["IR peaks", "MOLECULE IR peaks out output"],
    ["IR background", "MOLECULE IR background out output"]]) {
    const card = page.locator(".patch-mix-engine .layer-card").filter({ has: page.getByRole("heading", { name: layer, exact: true }) });
    assert.equal(await card.getByLabel(label, { exact: true }).count(), 1);
    assert.equal(await card.getByLabel(`${layer} volume`).count(), 1);
    assert.equal(await card.getByLabel(`${layer} pan`).count(), 1);
  }
  assert.equal(await page.getByLabel("Atomic layer volume").count(), 1);
  for (const [module, knob, port] of [
    ["vco", "Octave", "vco.pitch"], ["sub", "Sub level", "sub.out"],
    ["noise", "Noise mix", "noise.out"], ["lfo", "Rate", "lfo.cv"],
    ["vco2", "VCO 2 level", "vco2.pitch"], ["lfo2", "Rate", "lfo2.cv"],
    ["lfo3", "Rate", "lfo3.cv"], ["vcf2", "Cutoff", "vcf2.cutoff"],
    ["vcf3", "Resonance", "vcf3.resonance"], ["drums", null, "drums.out"],
    ["adsr", "Attack", "env.gate"], ["tempo", "Melody and effects tempo", null],
    ["seq", null, "seq.pitch"],
    ["vcf", "Cutoff", "vcf.cutoff"], ["vca", "VCA level", "vca.level"],
    ["eq", "Low", "eq.low"], ["distortion", "Drive", "distortion.drive"],
    ["chorus", "Rate", "chorus.rate"], ["phaser", "Rate", "phaser.rate"],
    ["delay", "Feedback", "delay.feedback"], ["reverb", "Room", "reverb.room"],
    ["gate", "Depth", "gate.depth"], ["output", "Master rack", "output.level"],
  ]) {
    const panel = page.locator(`.patch-module-${module}`);
    if (knob) assert.equal(await panel.getByLabel(knob, { exact: true }).count(), 1, `${module}: knob`);
    if (port) assert.equal(await panel.locator(`[data-port="${port}"]`).count(), 1, `${module}: jack`);
  }
  const portIds = await page.evaluate(async () =>
    (await import("/src/audio/patchbay.js")).patchPorts.map(port => port.id));
  for (const id of portIds) {
    assert.equal(await page.locator(`[data-port="${id}"]`).count(), 1, `${id}: unique jack`);
  }
  assert.ok(await page.locator(".patch-port-row.input small").evaluateAll(nodes => nodes.every(node => node.textContent === "IN")));
  assert.ok(await page.locator(".patch-port-row.output small").evaluateAll(nodes => nodes.every(node => node.textContent === "OUT")));
  await page.waitForFunction(() => {
    const board = document.querySelector(".patchbay-board");
    const bounds = board.getBoundingClientRect();
    const point = id => {
      const rect = board.querySelector(`[data-port="${id}"]`).getBoundingClientRect();
      return [rect.left + rect.width / 2 - bounds.left, rect.top + rect.height / 2 - bounds.top];
    };
    const paths = [...board.querySelectorAll(".patch-cables path")].map(path => {
      const match = /^M ([\d.-]+) ([\d.-]+) C .*, ([\d.-]+) ([\d.-]+)$/.exec(path.getAttribute("d"));
      return match && match.slice(1).map(Number);
    });
    const close = (a, b) => Math.abs(a - b) < 1;
    return [["vco.out", "mixer.in"], ["env.out", "vcf.in"], ["vcf.out", "vca.in"]]
      .every(([from, to]) => {
        const [x1, y1] = point(from);
        const [x2, y2] = point(to);
        return paths.some(path => path && close(path[0], x1) && close(path[1], y1) &&
          close(path[2], x2) && close(path[3], y2));
      });
  });
  const patchbayBorderColors = await page.locator(".patch-module")
    .evaluateAll(modules => modules.map(module => getComputedStyle(module).borderTopColor));
  assert.ok(new Set(patchbayBorderColors).size >= 3, patchbayBorderColors.join(", "));
  const lfoJack = page.getByLabel("LFO CV out");
  const cutoffJack = page.getByLabel("VCF Cutoff CV input");
  await lfoJack.click();
  await cutoffJack.click();
  await page.locator('.patch-cable-hit[data-from="lfo.cv"][data-to="vcf.cutoff"]').waitFor();
  const signalColors = await page.evaluate(() => {
    const layers = [...document.querySelectorAll(".patch-mix-engine .layer-card")];
    return Object.fromEntries(["audio", "cv", "gate"].map((type, index) => {
      const jack = document.querySelector(`.patch-jack.${type}`);
      const wire = document.querySelector(`.patch-wire.patch-cable-${type}`);
      const referenceLayer = layers[type === "audio" ? 2 : type === "cv" ? 1 : 0];
      return [type, {
        jack: getComputedStyle(jack).borderTopColor,
        cable: getComputedStyle(wire).stroke,
        layer: getComputedStyle(referenceLayer).borderTopColor,
      }];
    }));
  });
  assert.ok(Object.values(signalColors).every(({ jack, cable, layer }) =>
    jack === cable && cable === layer), JSON.stringify(signalColors));
  assert.equal(new Set(Object.values(signalColors).map(({ jack }) => jack)).size, 3, JSON.stringify(signalColors));
  const cableOnRack = page.locator('.patch-cable-hit[aria-label="Disconnect LFO CV out to VCF Cutoff CV"]');
  await cableOnRack.waitFor();
  const cableCount = await page.locator(".patch-cable-hit").count();
  await page.evaluate(() => {
    const path = document.querySelector(".patch-cable-hit");
    const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
    document.querySelector(".patch-module-vco .knob-input").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, clientX: point.x, clientY: point.y }));
  });
  assert.equal(await page.locator(".patch-cable-hit").count(), cableCount);
  const cablePoint = await cableOnRack.evaluate(path => {
    const board = path.closest(".patchbay-board");
    const workspace = document.querySelector(".workspace");
    for (let fraction = 0.1; fraction < 0.95; fraction += 0.025) {
      const local = path.getPointAtLength(path.getTotalLength() * fraction);
      let point = local.matrixTransform(path.getScreenCTM());
      workspace.scrollTop += point.y - window.innerHeight / 2;
      point = local.matrixTransform(path.getScreenCTM());
      const target = document.elementFromPoint(point.x, point.y);
      if (!target || !board.contains(target) || target.closest("button, input, select, label")) continue;
      const overlapping = [...board.querySelectorAll(".patch-cable-hit")].some(other => {
        if (other === path) return false;
        const length = other.getTotalLength();
        const steps = Math.max(24, Math.ceil(length / 8));
        return Array.from({ length: steps + 1 }, (_, step) => {
          const otherPoint = other.getPointAtLength(length * step / steps).matrixTransform(other.getScreenCTM());
          return (otherPoint.x - point.x) ** 2 + (otherPoint.y - point.y) ** 2 < 64;
        }).some(Boolean);
      });
      if (!overlapping) return { x: point.x, y: point.y };
    }
    return null;
  });
  assert.ok(cablePoint, "Cable must have a clickable, unobstructed segment");
  await page.mouse.click(cablePoint.x, cablePoint.y);
  await cableOnRack.waitFor({ state: "detached" });
  await lfoJack.click();
  await cutoffJack.click();
  await cableOnRack.waitFor();
  const snapshot = async () => {
    await page.getByRole("button", { name: "Save project" }).click();
    await page.getByText("Project saved.").waitFor();
    return JSON.parse(await readFile(projectPath, "utf8"));
  };
  const initialSnapshot = await snapshot();
  await page.getByRole("button", { name: "Randomize knobs" }).click();
  const randomizedKnobs = await snapshot();
  assert.deepEqual(randomizedKnobs.audio.patchbay, initialSnapshot.audio.patchbay);
  assert.equal(randomizedKnobs.audio.master, initialSnapshot.audio.master);
  const baseline = randomizedKnobs;
  const withoutCables = project => {
    const result = structuredClone(project);
    delete result.audio.patchbay.cables;
    return result;
  };
  await page.getByLabel("Patch pattern").selectOption("custom");
  await page.getByLabel("Patch pattern").selectOption("acid-303");
  assert.equal(await page.getByLabel("Modular source").inputValue(), "vco");
  assert.deepEqual(withoutCables(await snapshot()), withoutCables(baseline));
  await page.getByLabel("Patch pattern").selectOption("molecule-both");
  assert.deepEqual(withoutCables(await snapshot()), withoutCables(baseline));
  await page.getByRole("button", { name: "Randomize cables" }).click();
  const randomized = await snapshot();
  assert.deepEqual(withoutCables(randomized), withoutCables(baseline));
  for (const [from, to] of [["molecule.out", "vcaMixer.ch4.in"], ["vca.out", "mixer.ch1.in"],
    ["seq.audio", "mixer.ch2.in"], ["drums.out", "mixer.ch3.in"], ["mixer.out", "output.in"]]) {
    assert.ok(randomized.audio.patchbay.cables.some(cable => cable.from === from && cable.to === to));
  }
  await page.getByRole("button", { name: "Save cable pattern" }).click();
  await page.getByText("Cable pattern saved.").waitFor();
  const savedPattern = JSON.parse(await readFile(patchPath, "utf8"));
  assert.deepEqual(savedPattern, { format: "chem-music-studio-patch", version: 1, cables: randomized.audio.patchbay.cables });
  await page.getByLabel("Patch pattern").selectOption("acid-303");
  await page.getByRole("button", { name: "Load cable pattern" }).click();
  await page.getByText("Cable pattern loaded.").waitFor();
  assert.deepEqual(await snapshot(), randomized);
  await writeFile(patchPath, JSON.stringify({ ...savedPattern, audio: {} }));
  await page.getByRole("button", { name: "Load cable pattern" }).click();
  await page.getByRole("alert").filter({ hasText: "Invalid patch cable pattern." }).waitFor();
  assert.deepEqual(await snapshot(), randomized);
  await writeFile(patchPath, JSON.stringify({ ...savedPattern, cables: [{ from: "seq.gate", to: "vco.pitch" }] }));
  await page.getByRole("button", { name: "Load cable pattern" }).click();
  await page.getByRole("alert").filter({ hasText: "Invalid or duplicate connection" }).waitFor();
  assert.deepEqual(await snapshot(), randomized);
  await writeFile(patchPath, " ".repeat(64 * 1024 + 1));
  await page.getByRole("button", { name: "Load cable pattern" }).click();
  await page.getByRole("alert").filter({ hasText: "64 KB" }).waitFor();
  assert.deepEqual(await snapshot(), randomized);
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  });
  await page.getByRole("button", { name: "Load cable pattern" }).click();
  await page.getByText("Cable pattern load canceled.").waitFor();
  assert.deepEqual(await snapshot(), randomized);
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = async () => ({ canceled: true });
  });
  await page.getByRole("button", { name: "Save cable pattern" }).click();
  await page.getByText("Cable pattern save canceled.").waitFor();
  await app.evaluate(({ dialog }, paths) => {
    dialog.showSaveDialog = async (_window, options) => ({
      canceled: false, filePath: options.defaultPath.endsWith(".wav") ? paths.wav :
        options.defaultPath === "patch-cables.json" ? paths.patch : paths.project,
    });
  }, { project: projectPath, wav: wavPath, patch: patchPath });
  assert.deepEqual(await snapshot(), randomized);
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async (_window, options) => ({
      canceled: false, filePaths: [options.title === "Load cable pattern" ? paths.patch : paths.project],
    });
  }, { project: projectPath, patch: patchPath });
  await page.getByLabel("Patch pattern").selectOption("acid-303");
  await page.getByLabel("Modular source").selectOption("molecule");
  await page.getByLabel("MOLECULE Atoms out output").waitFor();
  await page.getByLabel("MOLECULE IR peaks out output").waitFor();
  await page.waitForFunction(() => {
    const board = document.querySelector(".patchbay-board");
    const bounds = board.getBoundingClientRect();
    const starts = [...board.querySelectorAll(".patch-cables path")].map(path => {
      const match = /^M ([\d.-]+) ([\d.-]+) C /.exec(path.getAttribute("d"));
      return match && [Number(match[1]), Number(match[2])];
    });
    return ["atoms", "peaks", "background"].every(layer => {
      const rect = board.querySelector(`[data-port="molecule.${layer}.out"]`).getBoundingClientRect();
      const x = rect.left + rect.width / 2 - bounds.left;
      const y = rect.top + rect.height / 2 - bounds.top;
      return starts.some(start => start && Math.abs(start[0] - x) < 1 && Math.abs(start[1] - y) < 1);
    });
  });
  const modularLayerVolume = page.getByLabel("Atomic layer volume");
  await modularLayerVolume.dblclick();
  await modularLayerVolume.focus();
  await modularLayerVolume.press("ArrowRight");
  assert.equal(await modularLayerVolume.inputValue(), "710");
  await modularLayerVolume.dblclick();
  assert.equal(await modularLayerVolume.inputValue(), "700");
  const atomCable = page.locator('.patch-cable-hit[data-from="molecule.atoms.out"][data-to="mixer.in"]');
  await atomCable.focus();
  await page.keyboard.press("Enter");
  await atomCable.waitFor({ state: "detached" });
  const moleculeJack = page.getByLabel("MOLECULE Atoms out output");
  const mixerJack = page.getByLabel("MIXER Audio in input");
  await moleculeJack.click();
  await mixerJack.click();
  await atomCable.waitFor();
  await page.getByLabel("LFO CV out").click();
  await page.getByLabel("EQ Low CV input").click();
  await page.getByLabel("ADSR CV out output", { exact: true }).click();
  await page.getByLabel("DISTORTION Drive CV input").click();
  await page.getByLabel("ADSR CV out output", { exact: true }).click();
  await page.getByLabel("DELAY Feedback CV input").click();
  await page.getByLabel("ADSR CV out output", { exact: true }).click();
  await page.getByLabel("ADSR Attack CV input").click();
  await page.getByLabel("Sequencer pattern").selectOption("arpeggio");
  assert.equal(await page.getByLabel("Sequencer length").inputValue(), "8");
  const rackOctave = page.locator(".patch-module-vco").getByLabel("Octave", { exact: true });
  await rackOctave.dblclick();
  await rackOctave.focus();
  await rackOctave.press("ArrowRight");
  await page.locator(".patch-module-vco").getByText("+1 oct", { exact: true }).waitFor();
  const kickStep = page.getByLabel("Kick step 1", { exact: true });
  const kickWasEnabled = (await kickStep.getAttribute("aria-pressed")) === "true";
  await kickStep.click();
  assert.equal(await kickStep.getAttribute("aria-pressed"), String(!kickWasEnabled));
  if (kickWasEnabled) await kickStep.click();
  assert.equal(await kickStep.getAttribute("aria-pressed"), "true");
  const accentStep = page.getByLabel("Accent step 3", { exact: true });
  if (await accentStep.getAttribute("aria-pressed") !== "true") await accentStep.click();
  await page.getByLabel("Accent volume", { exact: true }).fill("700");
  const channelFader = page.getByLabel("Channel 8 level", { exact: true });
  await channelFader.focus();
  await channelFader.press("Home");
  for (let i = 0; i < 40; i++) await channelFader.press("ArrowRight");
  const kickVolume = page.getByLabel("Kick volume", { exact: true });
  await kickVolume.dblclick();
  await kickVolume.focus();
  await kickVolume.press("ArrowLeft");
  const secondOctave = page.locator(".patch-module-vco2").getByLabel("Octave", { exact: true });
  await secondOctave.dblclick();
  await secondOctave.press("ArrowRight");
  await page.evaluate(() => {
    window.testSaveComplete = false;
    const notice = document.querySelector(".topbar .notice");
    const observer = new MutationObserver(() => {
      if (notice.textContent === "Project saved.") {
        window.testSaveComplete = true;
        observer.disconnect();
      }
    });
    observer.observe(notice, { childList: true, characterData: true, subtree: true });
  });
  await page.getByRole("button", { name: "Save project" }).click();
  await page.waitForFunction(() => window.testSaveComplete);
  const modularProject = JSON.parse(await readFile(projectPath, "utf8"));
  assert.equal(modularProject.audio.mode, "modular");
  assert.equal(modularProject.audio.patchbay.source, "molecule");
  assert.equal(modularProject.audio.sequencer.length, 8);
  assert.equal(modularProject.audio.synth.vco.octave, 1);
  assert.equal(modularProject.audio.modules.vco2.octave, 1);
  assert.equal(modularProject.audio.drums.kick[0], true);
  assert.equal(modularProject.audio.drumAccents[2], true);
  assert.equal(modularProject.audio.drumAccentVolume, 1.4);
  assert.equal(modularProject.audio.mixer.channels[7].level, 0.4);
  assert.equal(modularProject.audio.drumLevels.kick, 0.99);
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "env.cv" && cable.to === "vcf.cutoff"));
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "molecule.atoms.out" && cable.to === "mixer.in"));
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "molecule.peaks.out" && cable.to === "mixer.in"));
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "lfo.cv" && cable.to === "eq.low"));
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "env.cv" && cable.to === "distortion.drive"));
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "env.cv" && cable.to === "delay.feedback"));
  assert.ok(modularProject.audio.patchbay.cables.some(cable =>
    cable.from === "env.cv" && cable.to === "env.attack"));
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByText(modularProject.spectrumId ? "Spectrum loaded: Acetone." : "Project opened.").waitFor();
  assert.equal(await page.getByLabel("Modular source").inputValue(), "molecule");
  assert.equal(await page.getByLabel("Kick step 1", { exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByLabel("Accent step 3", { exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByLabel("Accent volume", { exact: true }).inputValue(), "700");
  assert.equal(await page.getByLabel("Channel 8 level", { exact: true }).inputValue(), "0.4");
  await page.locator(".patch-module-vco").getByText("+1 oct", { exact: true }).waitFor();
  for (const [from, to] of [["lfo.cv", "eq.low"], ["env.cv", "distortion.drive"],
    ["env.cv", "delay.feedback"], ["env.cv", "env.attack"]]) {
    await page.locator(`.patch-cable-hit[data-from="${from}"][data-to="${to}"]`).waitFor();
  }
  assert.deepEqual(errors, []);
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByLabel("Master volume keyboard step").selectOption("0.1");
  assert.equal(await page.getByLabel("Mode for new projects").inputValue(), "modular");
  await page.getByLabel("Mode for new projects").selectOption("modular");
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: /Studio/ }).first().click();
  await page.getByRole("heading", { name: "Patchbay" }).waitFor();
  await page.getByLabel("Play mode").waitFor();
  assert.equal(await page.getByLabel("Play mode").inputValue(), "modular");
  await page.getByRole("button", { name: "Save project" }).click();
  await page.getByText("Project saved.").waitFor();
  const newModularProject = JSON.parse(await readFile(projectPath, "utf8"));
  assert.equal(newModularProject.formula, "H2O");
  assert.equal(newModularProject.moleculeName, "Water");
  assert.equal(newModularProject.audio.patchbay.source, "both");
  assert.ok(newModularProject.audio.patchbay.cables.length > 0);
  for (const [from, to] of [["vco.out", "vcaMixer.ch1.in"], ["vca.out", "mixer.ch1.in"],
    ["molecule.out", "vcaMixer.ch4.in"], ["drums.out", "mixer.ch3.in"],
    ["seq.audio", "mixer.ch2.in"], ["mixer.out", "output.in"],
    ["seq.pitch", "vco.pitch"], ["seq.gate", "env.gate"]]) {
    assert.ok(newModularProject.audio.patchbay.cables.some(cable => cable.from === from && cable.to === to));
  }
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByLabel("Mode for new projects").selectOption("spectrum");
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("button", { name: /Studio/ }).first().click();
  await page.getByLabel("Play mode").selectOption("modular");
  for (const [from, to] of [["drums.out", "mixer.ch3.in"], ["mixer.out", "output.in"]]) {
    assert.equal(await page.locator(`.patch-cable-hit[data-from="${from}"][data-to="${to}"]`).count(), 1);
  }
  console.log("Electron: učitavanje, graf, Play/Stop, tri zvučna sloja, FX, projekt i WAV: OK");
} finally {
  if (app) await app.close();
  vite.kill();
  await rm(temporary, { recursive: true, force: true });
}
