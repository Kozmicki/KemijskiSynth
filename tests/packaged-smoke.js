import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";

// Smoke test pokreće već spremljeni macOS paket i provjerava da su izvorne NIST i WAV funkcije prisutne.
if (process.platform !== "darwin") throw new Error("Ovaj test očekuje macOS build.");
const temporary = await mkdtemp(path.join(os.tmpdir(), "kemijski-synth-package-"));
let app;
try {
  app = await _electron.launch({
    executablePath: path.resolve(process.env.PACKAGED_APP ||
      "release/mac/Chem Music Studio live.app/Contents/MacOS/Chem Music Studio live"),
    args: [`--user-data-dir=${temporary}`],
    timeout: 60000,
  });
  const page = await app.firstWindow();
  assert.equal(await page.title(), "Chem Music Studio live");
  assert.equal(await app.evaluate(({ app }) => app.getName()), "kemijski-synth");
  assert.equal(await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].label), "Chem Music Studio live");
  assert.ok(!(await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().items[0].submenu.items.map(item => item.label))).some(label => label.includes("kemijski-synth")));
  assert.equal(await realpath(await app.evaluate(({ app }) => app.getPath("userData"))),
    await realpath(temporary));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") console.error(message.text()); });
  await page.getByRole("heading", { name: "Patchbay" }).waitFor();
  assert.equal(await page.getByLabel("Modular source").inputValue(), "both");
  for (const [from, to] of [["vca.out", "mixer.ch1.in"], ["molecule.out", "vcaMixer.ch4.in"],
    ["drums.out", "mixer.ch3.in"], ["seq.audio", "mixer.ch2.in"], ["mixer.out", "output.in"]]) {
    assert.equal(await page.locator(`.patch-cable-hit[data-from="${from}"][data-to="${to}"]`).count(), 1);
  }
  await page.getByLabel("Drum pattern").selectOption("four-floor");
  await page.getByLabel("Accent step 1", { exact: true }).click();
  await page.getByLabel("Accent volume", { exact: true }).fill("900");
  const drumPatternPath = path.join(temporary, "drums.json");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, drumPatternPath);
  await page.getByRole("button", { name: "Save drum pattern" }).click();
  await page.getByText("Drum pattern saved.").waitFor();
  assert.equal(JSON.parse(await readFile(drumPatternPath, "utf8")).accentVolume, 1.8);
  await page.getByLabel("Drum pattern").selectOption("empty");
  await page.getByRole("button", { name: "Load drum pattern" }).click();
  await page.getByText("Drum pattern loaded.").waitFor();
  assert.equal(await page.getByLabel("Accent step 1", { exact: true }).getAttribute("aria-pressed"), "true");
  const savedDrums = JSON.parse(await readFile(drumPatternPath, "utf8")).drums;
  await writeFile(drumPatternPath, JSON.stringify({ format: "chem-music-studio-drums", version: 1, drums: savedDrums }));
  await page.getByRole("button", { name: "Load drum pattern" }).click();
  await page.waitForFunction(() =>
    document.querySelector('[aria-label="Accent step 1"]').getAttribute("aria-pressed") === "false");
  assert.equal(await page.getByLabel("Kick step 1", { exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByLabel("Accent volume", { exact: true }).inputValue(), "750");
  await page.getByRole("button", { name: "Play drums" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".drum-step.playing").length === 5);
  await page.getByRole("button", { name: "Stop drums" }).click();
  assert.equal(await page.locator(".drum-step.playing").count(), 0);
  const info = page.getByRole("button", { name: "ADSR module info", exact: true });
  const tooltip = page.locator("#rack-info-adsr");
  await info.hover();
  assert.equal(await tooltip.isVisible(), true);
  assert.match(await tooltip.innerText(), /The envelope starts with each layer/);
  assert.equal(await tooltip.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  }), true);
  await page.locator('[data-rack-id="adsr"] .rack-module-title').hover();
  assert.equal(await tooltip.isVisible(), false);
  const originalViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  for (const width of [850, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: originalViewport.height });
    const layout = await page.evaluate(() => {
      const scroller = document.querySelector(".mixer-scroll");
      const strips = document.querySelector(".mixer-strips");
      const outer = scroller.getBoundingClientRect();
      const inner = strips.getBoundingClientRect();
      return {
        overflow: scroller.scrollWidth > scroller.clientWidth,
        offset: Math.abs((outer.left + outer.right - inner.left - inner.right) / 2),
        titleSizes: [...document.querySelectorAll(".rack-module-title h2")]
          .map(title => getComputedStyle(title).fontSize),
      };
    });
    assert.ok(!layout.overflow && layout.offset < 1, `Packaged mixer should fit and be centered at ${width}px`);
    assert.equal(layout.titleSizes.length, 33);
    assert.ok(layout.titleSizes.every(size => size === "14px"), `Module titles at ${width}px`);
  }
  await page.setViewportSize(originalViewport);
  const modulation = page.locator('.patch-cable-hit[data-from="lfo.cv"], .patch-cable-hit[data-from="env.cv"]');
  while (await modulation.count()) {
    const count = await modulation.count();
    await modulation.first().focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(previous =>
      document.querySelectorAll('.patch-cable-hit[data-from="lfo.cv"], .patch-cable-hit[data-from="env.cv"]').length < previous, count);
  }
  const lfo2 = page.locator('[data-rack-id="lfo2"]');
  await lfo2.locator('input[type="checkbox"]').check();
  await lfo2.getByLabel("Rate", { exact: true }).fill("500");
  await lfo2.getByLabel("Depth", { exact: true }).fill("1000");
  await page.locator('[data-port="lfo2.cv"]').click();
  await page.locator('[data-port="mixer.ch6.gain"]').click();
  const gain = page.getByLabel("Channel 6 gain", { exact: true });
  assert.equal(await gain.isDisabled(), true);
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText("PLAYING", { exact: true }).waitFor();
  const cvSamples = [];
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(120);
    cvSamples.push(Number(await gain.inputValue()));
  }
  assert.ok(Math.max(...cvSamples) - Math.min(...cvSamples) > 100, `Packaged CV: ${cvSamples}`);
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  const cable = page.locator('.patch-cable-hit[data-from="lfo2.cv"][data-to="mixer.ch6.gain"]');
  await cable.focus();
  await page.keyboard.press("Enter");
  await cable.waitFor({ state: "detached" });
  assert.equal(await gain.isDisabled(), false);
  await page.getByRole("button", { name: /Library/ }).click();
  await page.getByLabel("Search spectra").fill("aceton");
  await page.getByRole("button", { name: /Acetone.*C3H6O/i }).click();
  await page.getByRole("img", { name: "IR spectrum Acetone" }).waitFor();
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText("PLAYING", { exact: true }).waitFor();
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  await page.getByRole("button", { name: /Studio/ }).first().click();
  await page.getByLabel("Play mode").selectOption("melody");
  await page.getByRole("button", { name: "Acid preset" }).click();
  await page.locator(".transport").getByRole("button", { name: /Play/ }).click();
  await page.getByText(/Playing IR peak .* cm⁻¹/).waitFor({ timeout: 10000 });
  await page.locator(".transport").getByRole("button", { name: /Stop/ }).click();
  const wav = path.join(temporary, "output.wav");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, wav);
  await page.getByRole("button", { name: /Export WAV/ }).click();
  await page.getByText("WAV exported.").waitFor({ timeout: 60000 });
  const bytes = await readFile(wav);
  assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
  assert.ok(bytes.subarray(44).some(byte => byte !== 0));
  assert.notEqual(bytes.length, 44 + 44100 * 2 * 2 * 8);
  const patch = path.join(temporary, "patch.json");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, patch);
  await page.getByLabel("Play mode").selectOption("modular");
  await page.getByRole("button", { name: "Randomize cables" }).click();
  await page.getByRole("button", { name: "Save cable pattern" }).click();
  await page.getByText("Cable pattern saved.").waitFor();
  const pattern = JSON.parse(await readFile(patch, "utf8"));
  assert.equal(pattern.format, "chem-music-studio-patch");
  assert.ok(pattern.cables.length > 0);
  await page.getByLabel("Patch pattern").selectOption("acid-303");
  await page.getByRole("button", { name: "Load cable pattern" }).click();
  await page.getByText("Cable pattern loaded.").waitFor();
  assert.equal(await page.locator(".patch-cable-hit").count(), pattern.cables.length);
  assert.deepEqual(errors, []);
  console.log("Pakirana macOS aplikacija: spektar, acid melodija, Play/Stop i WAV: OK");
} finally {
  if (app) await app.close();
  await rm(temporary, { recursive: true, force: true });
}
