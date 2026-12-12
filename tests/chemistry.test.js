import assert from "node:assert/strict";
import test from "node:test";
import { atomicFrequency, elements, elementsBySymbol } from "../src/chemistry/elements.js";
import { atomVoices, parseFormula, parseMoleculeFormulas } from "../src/chemistry/formulas.js";
import { irFrequency } from "../src/audio/irSounds.js";
import { initialAudioSettings } from "../src/audio/audioEngine.js";
import { randomizeKnobs } from "../src/audio/randomizeKnobs.js";
import { validateProject } from "../src/chemistry/projects.js";
import { melodyDuration, melodySequence, sequencerPatterns, sequencerSequence } from "../src/audio/melody.js";
import { drumPatterns, validateDrumPattern } from "../src/audio/drumPatterns.js";
import { defaultPatchCables, hasModularAudioPath, hasPatchCable, initialPatchCables, patchPresets, randomPatchCables, validatePatchCables, validatePatchPattern } from "../src/audio/patchbay.js";

// Testovi pokrivaju kemijske formule, projekte, audio-slojeve, bubnjeve, sekvencer i veze modularne police.
test("drum patterns preserve accents and migrate version 1", () => {
  const saved = { format: "chem-music-studio-drums", version: 1, drums: drumPatterns[1].drums };
  const upgraded = validateDrumPattern(saved);
  assert.deepEqual(upgraded, { ...saved, version: 2, accents: Array(16).fill(false), accentVolume: 1.5 });
  upgraded.accents[0] = true;
  upgraded.accentVolume = 1.8;
  assert.deepEqual(validateDrumPattern(upgraded), upgraded);
  const invalid = structuredClone(saved);
  invalid.drums.kick[0] = 1;
  assert.throws(() => validateDrumPattern(invalid), /Invalid 16-step drum pattern/);
  invalid.drums.kick = [true];
  assert.throws(() => validateDrumPattern(invalid), /Invalid 16-step drum pattern/);
  for (const bad of [{ accents: [true] }, { accents: Array(16).fill(1) },
    { accentVolume: -0.1 }, { accentVolume: 2.01 }, { accentVolume: NaN }]) {
    assert.throws(() => validateDrumPattern({ ...upgraded, ...bad }), /Invalid 16-step drum pattern/);
  }
});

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

test("formule odvojene zarezom ostaju zasebne molekule i dijele zbirno ograničenje atoma", () => {
  assert.deepEqual(parseMoleculeFormulas(" H2O, CO2 "), [{ H: 2, O: 1 }, { C: 1, O: 2 }]);
  assert.throws(() => parseMoleculeFormulas("H2O,"), /both sides/);
  assert.throws(() => parseMoleculeFormulas("H100000, H"), /100000/);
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
  const project = { version: 1, formula: "Ca(OH)2", moleculeName: "Calcium hydroxide", spectrumId: "nist:aceton.jdx",
    audio: structuredClone(initialAudioSettings) };
  assert.deepEqual(validateProject(project), project);
  const legacyMixerProject = structuredClone(project);
  legacyMixerProject.audio.mixer.channels.push(...Array.from({ length: 8 }, () =>
    ({ gain: 1, level: 1, pan: 0 })));
  assert.equal(validateProject(legacyMixerProject).audio.mixer.channels.length, 8);
  legacyMixerProject.audio.patchbay.cables.push({ from: "drums.kick.out", to: "mixer.ch16.in" });
  assert.throws(() => validateProject(legacyMixerProject), /channels 9–16/);
  const unsupportedMixerPatch = structuredClone(project);
  unsupportedMixerPatch.audio.patchbay.cables.push({ from: "drums.kick.out", to: "mixer.ch9.in" });
  assert.throws(() => validateProject(unsupportedMixerPatch), /channels 9–16/);
  const invalidMoleculeName = structuredClone(project);
  invalidMoleculeName.moleculeName = "x".repeat(201);
  assert.throws(() => validateProject(invalidMoleculeName), /valid Chem Music Studio/);
  const savedMaster = structuredClone(project);
  savedMaster.audio.master = 0.75;
  assert.equal(validateProject(savedMaster).audio.master, 0.75);
  assert.throws(() => validateProject({ ...project, formula: "Ca(OH" }));
  assert.equal(validateProject({ ...project, formula: "H2O, CO2" }).formula, "H2O, CO2");
  assert.throws(() => validateProject({ ...project, formula: "H2O, " }));
  assert.throws(() => validateProject({ ...project, spectrumId: "nist:../aceton.jdx" }));
  assert.throws(() => validateProject({ ...project, audio: { ...project.audio, master: 4 } }));
  const { mode, acid, ...oldAudio } = project.audio;
  delete oldAudio.patchbay;
  const migrated = validateProject({ ...project, audio: oldAudio });
  assert.equal(migrated.audio.mode, "spectrum");
  assert.deepEqual(migrated.audio.acid, initialAudioSettings.acid);
  assert.deepEqual(migrated.audio.patchbay, initialAudioSettings.patchbay);
  const oldPatchbayProject = structuredClone(project);
  delete oldPatchbayProject.audio.patchbay.source;
  assert.equal(validateProject(oldPatchbayProject).audio.patchbay.source, "vco");
  const bothSourceProject = structuredClone(project);
  bothSourceProject.audio.patchbay.source = "both";
  assert.equal(validateProject(bothSourceProject).audio.patchbay.source, "both");
  const partialModuleSettings = structuredClone(project);
  partialModuleSettings.audio.synth.vco = { octave: 1 };
  partialModuleSettings.audio.synth.vca = {};
  delete partialModuleSettings.audio.synth.lfo.depth;
  delete partialModuleSettings.audio.synth.filterEnvelope.amount;
  const upgradedModules = validateProject(partialModuleSettings).audio.synth;
  assert.deepEqual(upgradedModules.vco, { ...initialAudioSettings.synth.vco, octave: 1 });
  assert.deepEqual(upgradedModules.vca, initialAudioSettings.synth.vca);
  assert.equal(upgradedModules.lfo.depth, initialAudioSettings.synth.lfo.depth);
  assert.equal(upgradedModules.filterEnvelope.amount, initialAudioSettings.synth.filterEnvelope.amount);
  const invalidOctave = structuredClone(project);
  invalidOctave.audio.synth.vco.octave = 1.5;
  assert.throws(() => validateProject(invalidOctave), /synth\.vco\.octave/);
  const invalidPortamento = structuredClone(project);
  invalidPortamento.audio.synth.portamento = 0.6;
  assert.throws(() => validateProject(invalidPortamento), /synth\.portamento/);
  const invalidFilterEnvelope = structuredClone(project);
  invalidFilterEnvelope.audio.synth.filterEnvelope.amount = 2;
  assert.throws(() => validateProject(invalidFilterEnvelope), /synth\.filterEnvelope\.amount/);
  const invalidPatchSource = structuredClone(project);
  invalidPatchSource.audio.patchbay.source = "invalid";
  assert.throws(() => validateProject(invalidPatchSource), /patchbay\.source/);
  assert.throws(() => validateProject({ ...project, audio: { ...oldAudio, acid: {} } }));
  const legacyAudio = structuredClone(project.audio);
  delete legacyAudio.modules;
  delete legacyAudio.drums;
  delete legacyAudio.drumLevels;
  delete legacyAudio.drumAccents;
  delete legacyAudio.drumAccentVolume;
  delete legacyAudio.mixer;
  delete legacyAudio.mode;
  delete legacyAudio.acid;
  delete legacyAudio.synth;
  delete legacyAudio.eq;
  delete legacyAudio.sequencer;
  delete legacyAudio.patchbay;
  delete legacyAudio.filter.slope;
  const upgraded = validateProject({ ...project, audio: legacyAudio });
  assert.deepEqual(upgraded.audio.modules, initialAudioSettings.modules);
  assert.deepEqual(upgraded.audio.drums, initialAudioSettings.drums);
  assert.deepEqual(upgraded.audio.drumLevels, initialAudioSettings.drumLevels);
  assert.deepEqual(upgraded.audio.drumAccents, Array(16).fill(false));
  assert.equal(upgraded.audio.drumAccentVolume, 1.5);
  assert.deepEqual(upgraded.audio.mixer, initialAudioSettings.mixer);
  assert.equal(upgraded.audio.filter.slope, -12);
  assert.deepEqual(upgraded.audio.eq, initialAudioSettings.eq);
  assert.deepEqual(upgraded.audio.sequencer, initialAudioSettings.sequencer);
  assert.deepEqual(upgraded.audio.synth, initialAudioSettings.synth);
  const sequencerProject = structuredClone(project);
  sequencerProject.audio.drums.kick[3] = true;
  sequencerProject.audio.drumAccents[3] = true;
  sequencerProject.audio.drumAccentVolume = 1.8;
  sequencerProject.audio.modules.vcf2.cutoff = 320;
  assert.deepEqual(validateProject(sequencerProject).audio.drums, sequencerProject.audio.drums);
  assert.deepEqual(validateProject(sequencerProject).audio.drumAccents, sequencerProject.audio.drumAccents);
  assert.equal(validateProject(sequencerProject).audio.drumAccentVolume, 1.8);
  const oldDrumProject = structuredClone(sequencerProject);
  delete oldDrumProject.audio.drumAccents;
  delete oldDrumProject.audio.drumAccentVolume;
  const migratedDrums = validateProject(oldDrumProject).audio;
  assert.deepEqual(migratedDrums.drums, sequencerProject.audio.drums);
  assert.deepEqual(migratedDrums.drumAccents, Array(16).fill(false));
  assert.equal(migratedDrums.drumAccentVolume, 1.5);
  assert.throws(() => validateProject({ ...project, audio: { ...project.audio, drumAccentVolume: 2.1 } }), /drumAccentVolume/);
  assert.throws(() => validateProject({ ...project, audio: { ...project.audio, drumAccents: [true] } }), /drumAccents/);
  assert.equal(validateProject(sequencerProject).audio.modules.vcf2.cutoff, 320);
  const invalidDrums = structuredClone(sequencerProject);
  invalidDrums.audio.drums.kick.pop();
  assert.throws(() => validateProject(invalidDrums), /drums\.kick/);
  const invalidMixer = structuredClone(project);
  invalidMixer.audio.mixer.channels[7].gain = 2.1;
  assert.throws(() => validateProject(invalidMixer), /mixer\.channels\[7\]\.gain/);
  invalidMixer.audio.mixer.channels.pop();
  assert.throws(() => validateProject(invalidMixer), /mixer\.channels/);
  sequencerProject.audio.mode = "sequencer";
  sequencerProject.audio.waveform = "pulse";
  assert.equal(validateProject(sequencerProject).audio.mode, "sequencer");
  sequencerProject.audio.sequencer.steps[0].note = 25;
  assert.throws(() => validateProject(sequencerProject), /sequencer\.steps/);
});

test("patchbay validira tipove veza i čuva audio put do izlaza", () => {
  assert.equal(initialAudioSettings.mixer.channels.length, 8);
  assert.equal(initialAudioSettings.modules.vcaMixer.levels.length, 4);
  const cables = validatePatchCables(structuredClone(initialPatchCables));
  assert.ok(hasModularAudioPath(cables));
  for (const from of ["seq.gate", "tempo.clock", ...["kick", "snare", "closedHat", "openHat"]
    .map(name => `drums.${name}.gate`)]) {
    const cable = { from, to: "drums.accent.in" };
    assert.deepEqual(validatePatchCables([cable]), [cable]);
  }
  assert.deepEqual(validatePatchCables([{ from: "drums.accent.out", to: "env.gate" }]),
    [{ from: "drums.accent.out", to: "env.gate" }]);
  assert.throws(() => validatePatchCables([{ from: "drums.accent.out", to: "drums.accent.in" }]),
    /Invalid or duplicate connection/);
  for (const [from, to] of [["tempo.clock", "seq.gate.in"], ["drums.gate", "seq.gate.in"],
    ["tempo.clock", "drums.gate.in"], ["seq.gate", "drums.gate.in"],
    ["drums.gate", "env.gate"], ["drums.gate", "drums.accent.in"]]) {
    assert.deepEqual(validatePatchCables([{ from, to }]), [{ from, to }]);
  }
  assert.throws(() => validatePatchCables([{ from: "seq.gate", to: "drums.gate.in" },
    { from: "drums.gate", to: "seq.gate.in" }]), /gate feedback/);
  const extraRoute = [
    { from: "vco2.out", to: "mixer.in" }, { from: "mixer.out", to: "env.in" },
    { from: "env.out", to: "vcf2.in" }, { from: "vcf2.out", to: "vcf3.in" },
    { from: "vcf3.out", to: "vca.in" }, { from: "vca.out", to: "output.in" },
    { from: "seq.pitch", to: "vco2.pitch" }, { from: "seq.gate", to: "env.gate" },
    { from: "lfo2.cv", to: "vcf2.cutoff" }, { from: "lfo3.cv", to: "vcf3.resonance" },
    { from: "drums.out", to: "output.in" },
  ];
  assert.ok(hasModularAudioPath(validatePatchCables(extraRoute), "vco"));
  const routed = [
    { from: "drums.kick.out", to: "mixer.ch8.in" },
    { from: "mixer.out", to: "output.in" },
  ];
  assert.ok(hasModularAudioPath(validatePatchCables(routed), "drums.kick.out"));
  const extraVcaRoute = [
    { from: "vco.out", to: "vca2.in" }, { from: "vca2.out", to: "output.in" },
    { from: "seq.pitch", to: "vco.pitch" }, { from: "seq.gate", to: "env.gate" },
    { from: "lfo.cv", to: "vca2.level" },
  ];
  assert.ok(hasModularAudioPath(validatePatchCables(extraVcaRoute), "vco"));
  const vcaMixerRoute = [
    { from: "vco.out", to: "vcaMixer.ch1.in" }, { from: "vcaMixer.out", to: "output.in" },
    { from: "seq.pitch", to: "vco.pitch" }, { from: "seq.gate", to: "env.gate" },
  ];
  assert.ok(hasModularAudioPath(validatePatchCables(vcaMixerRoute), "vco"));
  assert.throws(() => validatePatchCables([
    ...initialPatchCables, { from: "vca.out", to: "mixer.ch1.in" },
  ]), /feedback loops/);
  for (const from of ["lfo.cv", "env.cv"]) {
    for (const to of ["eq.low", "eq.mid", "eq.high", "distortion.drive", "vcf.resonance", "output.level",
      "eq.lowFrequency", "eq.highFrequency", "distortion.mix", "chorus.rate", "chorus.mix",
      "phaser.rate", "phaser.mix", "delay.time", "delay.feedback", "delay.mix",
      "reverb.room", "reverb.mix", "gate.depth"]) {
      assert.deepEqual(validatePatchCables([...cables, { from, to }]).at(-1), { from, to });
    }
  }
  assert.deepEqual(validatePatchCables([...cables, { from: "env.cv", to: "lfo.rate" }]).at(-1),
    { from: "env.cv", to: "lfo.rate" });
  for (const parameter of ["attack", "decay", "sustain", "release"]) {
    const cable = { from: "env.cv", to: `env.${parameter}` };
    assert.deepEqual(validatePatchCables([...cables, cable]).at(-1), cable);
  }
  const cvCables = [...cables, { from: "lfo.cv", to: "eq.low" },
    { from: "env.cv", to: "eq.low" }, { from: "env.cv", to: "distortion.drive" }];
  const cvProject = { version: 1, formula: "H2O", spectrumId: null,
    audio: { ...structuredClone(initialAudioSettings), mode: "modular",
      patchbay: { source: "vco", cables: cvCables } } };
  assert.deepEqual(validateProject(JSON.parse(JSON.stringify(cvProject))).audio.patchbay.cables, cvCables);
  assert.throws(() => validatePatchCables([...cables, { from: "seq.gate", to: "vco.pitch" }]), /Invalid/);
  assert.throws(() => validatePatchCables([...cables, cables[0]]), /duplicate/);
  assert.equal(hasModularAudioPath(cables.filter(cable => cable.to !== "vca.in")), false);
  assert.ok(patchPresets.every(preset => hasModularAudioPath(validatePatchCables(preset.cables))));
  assert.equal(patchPresets.find(preset => preset.id === "molecule-filter").source, "molecule");
  assert.equal(patchPresets.find(preset => preset.id === "molecule-both").source, "both");
  assert.ok(patchPresets.length >= 12);
  for (const preset of patchPresets) {
    const { filter, synth, acid, ...settings } = preset.settings;
    const audio = {
      ...structuredClone(initialAudioSettings), ...settings,
      filter: { ...initialAudioSettings.filter, ...filter },
      synth: { ...initialAudioSettings.synth, ...synth,
        lfo: { ...initialAudioSettings.synth.lfo, ...synth.lfo } },
      ...(acid ? { acid: { ...initialAudioSettings.acid, ...acid } } : {}),
      patchbay: { source: preset.source, cables: preset.cables },
    };
    assert.doesNotThrow(() => validateProject({
      version: 1, formula: "H2O", spectrumId: null, audio,
    }), preset.id);
  }
  assert.deepEqual(validateProject({
    version: 1, formula: "H2O", spectrumId: null,
    audio: { ...structuredClone(initialAudioSettings), mode: "modular" },
  }).audio.patchbay.cables, initialPatchCables);
});

test("randomizacija čuva tempo, master, miksere i glasnoće bubnjeva", () => {
  const settings = structuredClone(initialAudioSettings);
  settings.master = 0.73;
  settings.bpm = 137;
  Object.assign(settings.eq, { low: -4, mid: 3, high: 6 });
  Object.assign(settings.layers.atoms, { volume: 0.3, pan: -0.5 });
  Object.assign(settings.layers.peaks, { volume: 0.5, pan: 0.2 });
  Object.assign(settings.layers.background, { volume: 0.8, pan: 0.7 });
  settings.mixer.channels.forEach((channel, index) =>
    Object.assign(channel, { gain: 0.1 * index, pan: -0.5, level: 0.4 }));
  Object.assign(settings.mixer, { gain: 1.5, pan: 0.3, level: 0.6 });
  Object.assign(settings.drumLevels, { kick: 0.2, snare: 0.3, closedHat: 0.4, openHat: 0.5 });
  const original = structuredClone(settings);
  const randomized = randomizeKnobs(settings, () => 0.5);
  assert.notEqual(randomized.filter.cutoff, settings.filter.cutoff);
  assert.equal(randomized.master, settings.master);
  assert.equal(randomized.bpm, settings.bpm);
  for (const band of ["low", "mid", "high"]) assert.equal(randomized.eq[band], settings.eq[band]);
  assert.deepEqual(randomized.layers, settings.layers);
  assert.deepEqual(randomized.mixer, settings.mixer);
  assert.deepEqual(randomized.drumLevels, settings.drumLevels);
  assert.deepEqual(randomized.patchbay, settings.patchbay);
  assert.deepEqual(randomized.sequencer, settings.sequencer);
  assert.deepEqual(randomized.drums, settings.drums);
  assert.equal(randomized.filter.enabled, settings.filter.enabled);
  assert.equal(randomized.fx.delay.sync, settings.fx.delay.sync);
  assert.ok(Number.isInteger(randomized.synth.vco.octave));
  assert.ok(randomized.modules.vcf2.cutoff >= 40 && randomized.modules.vcf2.cutoff <= 18000);
  assert.deepEqual(settings, original);
});

test("početne randomizirane postavke zadržavaju tempo 150 i maksimalne glasnoće bubnjeva", () => {
  const randomized = randomizeKnobs(initialAudioSettings, () => 0);
  assert.equal(randomized.bpm, 150);
  assert.deepEqual(randomized.drumLevels, { kick: 1, snare: 1, closedHat: 1, openHat: 1 });
});

test("randomizing keeps CV-connected controls at their saved base values", () => {
  const settings = structuredClone(initialAudioSettings);
  settings.mode = "modular";
  settings.synth.noiseLevel = 0.5;
  settings.synth.subLevel = 0.5;
  settings.patchbay.cables.push(
    { from: "lfo.cv", to: "env.attack" },
    { from: "lfo.cv", to: "vcf.resonance" },
    { from: "lfo.cv", to: "sub.level" },
    { from: "lfo.cv", to: "vcaMixer.ch1.level" },
    { from: "lfo.cv", to: "distortion.drive" });
  const randomized = randomizeKnobs(settings, () => 0);
  assert.equal(randomized.attack, settings.attack);
  assert.equal(randomized.filter.q, settings.filter.q);
  assert.equal(randomized.synth.subLevel, settings.synth.subLevel);
  assert.equal(randomized.modules.vcaMixer.levels[0], settings.modules.vcaMixer.levels[0]);
  assert.equal(randomized.fx.distortion.amount, settings.fx.distortion.amount);
  assert.notEqual(randomized.synth.noiseLevel, settings.synth.noiseLevel);
  settings.mode = "melody";
  assert.notEqual(randomizeKnobs(settings, () => 0).filter.q, settings.filter.q);
});

test("random cable patterns have valid source paths and mandatory gate and pitch", () => {
  for (const source of ["vco", "molecule", "both"]) {
    for (const cables of [defaultPatchCables(source, () => 0), defaultPatchCables(source, () => 1),
      ...Array.from({ length: 200 }, () => randomPatchCables(source))]) {
      assert.deepEqual(validatePatchCables(cables), cables);
      for (const [from, to] of [["molecule.out", "vcaMixer.ch4.in"], ["vcaMixer.out", "env.in"],
        ["env.out", "vcf.in"], ["vca.out", "mixer.ch1.in"], ["seq.audio", "mixer.ch2.in"],
        ["drums.out", "mixer.ch3.in"], ["mixer.out", "output.in"]]) {
        assert.ok(hasPatchCable(cables, from, to), `${source}: ${from} → ${to}`);
      }
      assert.deepEqual(cables.filter(cable => cable.to === "output.in"),
        [{ from: "mixer.out", to: "output.in" }]);
      assert.ok(hasModularAudioPath(cables, "molecule.out"));
      assert.ok(hasModularAudioPath(cables, "seq.audio"));
      assert.ok(hasModularAudioPath(cables, "drums.out"));
      assert.ok(hasModularAudioPath(cables, source));
      if (source === "both") {
        assert.ok(hasModularAudioPath(cables, "vco"));
        assert.ok(hasModularAudioPath(cables, "molecule"));
      }
      assert.ok(hasPatchCable(cables, "seq.gate", "env.gate"));
      if (source !== "molecule") assert.ok(hasPatchCable(cables, "seq.pitch", "vco.pitch"));
    }
  }
  assert.throws(() => randomPatchCables("invalid"));
});

test("patch pattern validation accepts only valid cable-only files", () => {
  const pattern = { format: "chem-music-studio-patch", version: 1, cables: initialPatchCables };
  assert.deepEqual(validatePatchPattern(JSON.parse(JSON.stringify(pattern))), pattern);
  for (const invalid of [null, {}, { ...pattern, version: 2 }, { ...pattern, audio: {} },
    { ...pattern, cables: [{ from: "seq.gate", to: "vco.pitch" }] },
    { ...pattern, cables: [...initialPatchCables, initialPatchCables[0]] }]) {
    assert.throws(() => validatePatchPattern(invalid));
  }
});

test("sekvencer patterni spremaju note, pauze, accent i slide", () => {
  assert.ok(sequencerPatterns.length >= 12);
  assert.equal(new Set(sequencerPatterns.map(pattern => pattern.id)).size, sequencerPatterns.length);
  assert.ok(sequencerPatterns.some(pattern => pattern.length === 24));
  assert.ok(sequencerPatterns.some(pattern => pattern.length === 32));
  assert.ok(sequencerPatterns.every(pattern => pattern.steps.length === 32 &&
    pattern.steps.every(step => Number.isInteger(step.note) && step.note >= 0 && step.note <= 24)));
  const acid = sequencerPatterns.find(pattern => pattern.id === "acid");
  assert.equal(acid.length, 16);
  assert.deepEqual(acid.steps, initialAudioSettings.sequencer.steps);
  const pulse = sequencerPatterns.find(pattern => pattern.id === "pulse");
  assert.equal(pulse.length, 16);
  assert.deepEqual(pulse.steps.slice(0, 5).map(step => step.enabled), [true, false, false, false, true]);
});

test("melodija svira pojedine atome ili izmjerene vrhove i izvoz traje jedan krug", () => {
  const settings = structuredClone(initialAudioSettings);
  const atoms = melodySequence({ H: 2, O: 1 }, null, settings);
  assert.deepEqual(atoms.notes.map(note => note.symbol), ["H", "H", "O"]);
  assert.ok(atoms.notes.every(note => note.frequency >= 130 && note.frequency <= 525));
  assert.equal(melodyDuration(atoms, 120), 0.75);
  const combined = melodySequence({ H: 2, O: 3, C: 1 }, null, settings,
    [{ H: 2, O: 1 }, { C: 1, O: 2 }]);
  assert.deepEqual(combined.notes.map(note => note.symbol), ["H", "H", "O", "C", "O", "O"]);
  const peaks = melodySequence({ H: 2, O: 1 }, { peaks: [
    { wavenumber: 2000, strength: 0.5 }, { wavenumber: 1000, strength: 0.8 },
  ] }, settings);
  assert.equal(peaks.layer, "peaks");
  assert.deepEqual(peaks.notes.map(note => note.wavenumber), [1000, 2000]);
  settings.layers.peaks.enabled = false;
  assert.equal(melodySequence({ H: 2, O: 1 }, { peaks: [{ wavenumber: 1000, strength: 1 }] }, settings).layer, "atoms");
  assert.throws(() => melodyDuration(atoms, 0), /BPM/);
  assert.throws(() => melodyDuration({ notes: [] }, 120), /melody/);
});

test("32-step sekvencer čuva pauze, accent, slide i trajanje obrasca", () => {
  const settings = structuredClone(initialAudioSettings);
  settings.sequencer.length = 32;
  settings.sequencer.steps[0] = { enabled: true, note: 12, accent: true, slide: false };
  settings.sequencer.steps[1] = { enabled: false, note: 7, accent: false, slide: true };
  const sequence = sequencerSequence(settings.sequencer);
  assert.equal(sequence.kind, "sequencer");
  assert.equal(sequence.notes.length, 32);
  assert.deepEqual(sequence.notes[0], {
    frequency: 130.8127826502993, note: "C3", kind: "step", step: 0,
    enabled: true, accent: true, slide: false, strength: 1,
  });
  assert.equal(sequence.notes[1].enabled, false);
  assert.equal(sequence.notes[1].note, "G2");
  assert.equal(melodyDuration(sequence, 120), 8);
  sequence.notes.forEach(note => { note.enabled = false; });
  assert.throws(() => melodyDuration(sequence, 120), /sequencer step/);
});
