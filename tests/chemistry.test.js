import assert from "node:assert/strict";
import test from "node:test";
import { atomicFrequency, elements, elementsBySymbol } from "../src/chemistry/elements.js";
import { atomVoices, parseFormula } from "../src/chemistry/formulas.js";
import { irFrequency } from "../src/audio/irSounds.js";
import { initialAudioSettings } from "../src/audio/audioEngine.js";
import { validateProject } from "../src/chemistry/projects.js";
import { melodyDuration, melodySequence } from "../src/audio/melody.js";

test("svih 118 elemenata i H = C4 prema zadanoj formuli", () => {
  assert.equal(elements.length, 118);
  assert.equal(new Set(elements.map(element => element.symbol)).size, 118);
  assert.equal(atomicFrequency(1), 261.625565);
  assert.ok(Math.abs(atomicFrequency(13) - 523.25113) < 1e-8);
  assert.equal(elementsBySymbol.H.note, "C4");
  assert.throws(() => atomicFrequency(0));
});

test("formula podržava indekse i ugniježđene zagrade", () => {
  assert.deepEqual(parseFormula("H2O"), { H: 2, O: 1 });
  assert.deepEqual(parseFormula("C3H6O"), { C: 3, H: 6, O: 1 });
  assert.deepEqual(parseFormula("C2H6O"), { C: 2, H: 6, O: 1 });
  assert.deepEqual(parseFormula("C6H12O6"), { C: 6, H: 12, O: 6 });
  assert.deepEqual(parseFormula("Ca(OH)2"), { Ca: 1, O: 2, H: 2 });
  assert.deepEqual(parseFormula("Al2(SO4)3"), { Al: 2, S: 3, O: 12 });
  assert.deepEqual(parseFormula("K4(ON(SO3)2)2"), { K: 4, O: 14, N: 2, S: 4 });
});

test("nevaljane i prevelike formule se odbijaju", () => {
  for (const formula of ["", "H0", "Xx2", "Ca(OH", "H2O)", "()", "H2 O", "C100001"]) {
    assert.throws(() => parseFormula(formula), formula);
  }
  assert.throws(() => atomVoices(parseFormula("H129")), /128/);
});

test("C3H6O daje deset zasebnih atomskih glasova", () => {
  const voices = atomVoices(parseFormula("C3H6O"));
  assert.equal(voices.length, 10);
  assert.equal(voices.filter(voice => voice.symbol === "C").length, 3);
  assert.equal(voices.filter(voice => voice.symbol === "H").length, 6);
  assert.equal(voices.filter(voice => voice.symbol === "O").length, 1);
});

test("IR valni broj pretvara se u frekvenciju po zadanoj formuli", () => {
  assert.equal(irFrequency(1000), 29979245800 * 1000 / 2 ** 37);
  assert.throws(() => irFrequency(0));
});

test("projekt čuva postavke i odbija neispravne podatke", () => {
  const project = { version: 1, formula: "Ca(OH)2", spectrumId: "nist:aceton.jdx",
    audio: structuredClone(initialAudioSettings) };
  assert.deepEqual(validateProject(project), project);
  assert.throws(() => validateProject({ ...project, formula: "Ca(OH" }));
  assert.throws(() => validateProject({ ...project, spectrumId: "nist:../aceton.jdx" }));
  assert.throws(() => validateProject({ ...project, audio: { ...project.audio, master: 4 } }));
  const { mode, acid, ...oldAudio } = project.audio;
  const migrated = validateProject({ ...project, audio: oldAudio });
  assert.equal(migrated.audio.mode, "spectrum");
  assert.deepEqual(migrated.audio.acid, initialAudioSettings.acid);
  assert.throws(() => validateProject({ ...project, audio: { ...oldAudio, acid: {} } }));
});

test("melodija svira pojedine atome ili izmjerene vrhove i izvoz traje jedan krug", () => {
  const settings = structuredClone(initialAudioSettings);
  const atoms = melodySequence({ H: 2, O: 1 }, null, settings);
  assert.deepEqual(atoms.notes.map(note => note.symbol), ["H", "H", "O"]);
  assert.ok(atoms.notes.every(note => note.frequency >= 130 && note.frequency <= 525));
  assert.equal(melodyDuration(atoms, 120), 0.75);
  const peaks = melodySequence({ H: 2, O: 1 }, { peaks: [
    { wavenumber: 2000, strength: 0.5 }, { wavenumber: 1000, strength: 0.8 },
  ] }, settings);
  assert.equal(peaks.layer, "peaks");
  assert.deepEqual(peaks.notes.map(note => note.wavenumber), [1000, 2000]);
  settings.layers.peaks.enabled = false;
  assert.equal(melodySequence({ H: 2, O: 1 }, { peaks: [{ wavenumber: 1000, strength: 1 }] }, settings).layer, "atoms");
  assert.throws(() => melodyDuration(atoms, 0), /BPM/);
  assert.throws(() => melodyDuration({ notes: [] }, 120), /melodiju/);
});
