import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";

if (process.platform !== "darwin") throw new Error("Ovaj test očekuje macOS build.");
const temporary = await mkdtemp(path.join(os.tmpdir(), "kemijski-synth-package-"));
let app;
try {
  app = await _electron.launch({
    executablePath: path.resolve("release/mac/Chem Beat Studio.app/Contents/MacOS/Chem Beat Studio"),
    args: [`--user-data-dir=${temporary}`],
    timeout: 60000,
  });
  const page = await app.firstWindow();
  assert.equal(await page.title(), "Chem Beat Studio");
  assert.equal(await app.evaluate(({ app }) => app.getName()), "kemijski-synth");
  assert.equal(await realpath(await app.evaluate(({ app }) => app.getPath("userData"))),
    await realpath(temporary));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") console.error(message.text()); });
  await page.getByRole("button", { name: /Biblioteka/ }).click();
  await page.getByLabel("Pretraži spektre").fill("aceton");
  await page.getByRole("button", { name: /Aceton.*C3H6O/i }).click();
  await page.getByRole("img", { name: "IR spektar Aceton" }).waitFor();
  await page.getByRole("button", { name: /Play/ }).click();
  await page.getByText("SVIRA", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Stop/ }).click();
  await page.getByRole("button", { name: /Studio/ }).first().click();
  await page.getByRole("button", { name: "Acid preset" }).click();
  await page.getByRole("button", { name: /Play/ }).click();
  await page.getByText(/Svira IR vrh .* cm⁻¹/).waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: /Stop/ }).click();
  const wav = path.join(temporary, "output.wav");
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  }, wav);
  await page.getByRole("button", { name: /Izvezi WAV/ }).click();
  await page.getByText("WAV je izvezen.").waitFor({ timeout: 60000 });
  const bytes = await readFile(wav);
  assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
  assert.ok(bytes.subarray(44).some(byte => byte !== 0));
  assert.notEqual(bytes.length, 44 + 44100 * 2 * 2 * 8);
  assert.deepEqual(errors, []);
  console.log("Pakirana macOS aplikacija: spektar, acid melodija, Play/Stop i WAV: OK");
} finally {
  if (app) await app.close();
  await rm(temporary, { recursive: true, force: true });
}
