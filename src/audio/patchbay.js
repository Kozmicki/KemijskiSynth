export const mixerChannelCount = 8;
export const vcaMixerChannelCount = 4;
export const legacyMixerChannels = {
  "vco.out": 0, "vco2.out": 1, "sub.out": 2, "noise.out": 3,
  "molecule.atoms.out": 4, "molecule.peaks.out": 5, "molecule.background.out": 6,
  "molecule.out": 7,
};
const mixerInputs = Array.from({ length: mixerChannelCount }, (_, index) => `mixer.ch${index + 1}.in`);
const mixerSources = [...Object.keys(legacyMixerChannels), "drums.out", "seq.audio",
  ...["kick", "snare", "closedHat", "openHat"].map(name => `drums.${name}.out`),
  "vcf.out", "vcf2.out", "vcf3.out", "vca.out", "vca2.out", "vca3.out", "vcaMixer.out"];
const additionalVcaInputs = ["vca2.in", "vca3.in",
  ...Array.from({ length: vcaMixerChannelCount }, (_, index) => `vcaMixer.ch${index + 1}.in`)];
const additionalVcaOutputs = ["vca2.out", "vca3.out", "vcaMixer.out"];
const extraCvPorts = [
  ...["vco", "vco2"].flatMap(id => ["octave", "semitone", "fine", "level", "pulseWidth"]
    .map(name => ({ id: `${id}.${name}`, module: id.toUpperCase(), label: `${name} CV` }))),
  ...["sub", "noise"].map(id => ({ id: `${id}.level`, module: id.toUpperCase(), label: "Level CV" })),
  { id: "chorus.depth", module: "CHORUS", label: "Depth CV" },
  { id: "tempo.bpm", module: "TEMPO", label: "Tempo CV" },
  { id: "vco.portamento", module: "VCO", label: "Portamento CV" },
  ...["amount", "decay", "accent", "slide"].map(name =>
    ({ id: `acid.${name}`, module: "ACID", label: `${name} CV` })),
  ...["amount", "attack", "decay", "sustain", "release"].map(name =>
    ({ id: `vcfEnvelope.${name}`, module: "VCF ENVELOPE", label: `${name} CV` })),
  ...["lfo", "lfo2", "lfo3"].flatMap(id => (id === "lfo" ? ["depth"] : ["rate", "depth"])
    .map(name => ({ id: `${id}.${name}`, module: id.toUpperCase(), label: `${name} CV` }))),
  ...["atoms", "peaks", "background"].flatMap(id => ["volume", "pan"]
    .map(name => ({ id: `molecule.${id}.${name}`, module: "MOLECULE", label: `${id} ${name} CV` }))),
  ...["kick", "snare", "closedHat", "openHat"].map(id =>
    ({ id: `drums.${id}.level`, module: "DRUMS", label: `${id} level CV` })),
  ...Array.from({ length: mixerChannelCount }, (_, index) =>
    ["gain", "level", "pan"].map(name => ({
      id: `mixer.ch${index + 1}.${name}`, module: "MIXER", label: `Channel ${index + 1} ${name} CV`,
    }))).flat(),
  ...["gain", "level", "pan"].map(name =>
    ({ id: `mixer.master.${name}`, module: "MIXER", label: `Master ${name} CV` })),
  ...["vca2", "vca3"].map(id => ({ id: `${id}.level`, module: id.toUpperCase(), label: "Level CV" })),
  ...Array.from({ length: vcaMixerChannelCount }, (_, index) =>
    ({ id: `vcaMixer.ch${index + 1}.level`, module: "VCA MIXER", label: `Channel ${index + 1} level CV` })),
];

export const patchPorts = [
  { id: "vco.out", module: "VCO", label: "Audio out", direction: "output", type: "audio" },
  { id: "vco.pitch", module: "VCO", label: "1V/oct", direction: "input", type: "cv" },
  { id: "sub.out", module: "SUB", label: "Audio out", direction: "output", type: "audio" },
  { id: "noise.out", module: "NOISE", label: "Audio out", direction: "output", type: "audio" },
  { id: "molecule.out", module: "MOLECULE", label: "All layers out", direction: "output", type: "audio" },
  { id: "molecule.atoms.out", module: "MOLECULE", label: "Atoms out", direction: "output", type: "audio" },
  { id: "molecule.peaks.out", module: "MOLECULE", label: "IR peaks out", direction: "output", type: "audio" },
  { id: "molecule.background.out", module: "MOLECULE", label: "IR background out", direction: "output", type: "audio" },
  { id: "lfo.cv", module: "LFO", label: "CV out", direction: "output", type: "cv" },
  { id: "lfo.rate", module: "LFO", label: "Rate CV", direction: "input", type: "cv" },
  { id: "seq.pitch", module: "SEQ", label: "Pitch CV", direction: "output", type: "cv" },
  { id: "seq.gate.in", module: "SEQ", label: "Master gate", direction: "input", type: "gate" },
  { id: "seq.gate", module: "SEQ", label: "Master gate", direction: "output", type: "gate" },
  { id: "seq.audio", module: "SEQ", label: "Bass audio", direction: "output", type: "audio" },
  { id: "tempo.clock", module: "TEMPO", label: "Clock out", direction: "output", type: "gate" },
  { id: "mixer.in", module: "MIXER", label: "Audio in", direction: "input", type: "audio" },
  { id: "mixer.out", module: "MIXER", label: "Audio out", direction: "output", type: "audio" },
  ...mixerInputs.map((id, index) => ({
    id, module: "MIXER", label: `Channel ${index + 1} audio`, direction: "input", type: "audio",
  })),
  ...extraCvPorts.map(port => ({ ...port, direction: "input", type: "cv" })),
  { id: "env.in", module: "ADSR", label: "Audio in", direction: "input", type: "audio" },
  { id: "env.out", module: "ADSR", label: "Audio out", direction: "output", type: "audio" },
  { id: "env.cv", module: "ADSR", label: "CV out", direction: "output", type: "cv" },
  { id: "env.gate", module: "ADSR", label: "Gate in", direction: "input", type: "gate" },
  { id: "env.attack", module: "ADSR", label: "Attack CV", direction: "input", type: "cv" },
  { id: "env.decay", module: "ADSR", label: "Decay CV", direction: "input", type: "cv" },
  { id: "env.sustain", module: "ADSR", label: "Sustain CV", direction: "input", type: "cv" },
  { id: "env.release", module: "ADSR", label: "Release CV", direction: "input", type: "cv" },
  { id: "vcf.in", module: "VCF", label: "Audio in", direction: "input", type: "audio" },
  { id: "vcf.out", module: "VCF", label: "Audio out", direction: "output", type: "audio" },
  { id: "vcf.cutoff", module: "VCF", label: "Cutoff CV", direction: "input", type: "cv" },
  { id: "vcf.resonance", module: "VCF", label: "Resonance CV", direction: "input", type: "cv" },
  { id: "vca.in", module: "VCA", label: "Audio in", direction: "input", type: "audio" },
  { id: "vca.out", module: "VCA", label: "Audio out", direction: "output", type: "audio" },
  { id: "vca.level", module: "VCA", label: "Level CV", direction: "input", type: "cv" },
  ...["vca2", "vca3"].flatMap(id => [
    { id: `${id}.in`, module: id.toUpperCase(), label: "Audio in", direction: "input", type: "audio" },
    { id: `${id}.out`, module: id.toUpperCase(), label: "Audio out", direction: "output", type: "audio" },
  ]),
  ...Array.from({ length: vcaMixerChannelCount }, (_, index) => ({
    id: `vcaMixer.ch${index + 1}.in`, module: "VCA MIXER", label: `Channel ${index + 1} audio`,
    direction: "input", type: "audio",
  })),
  { id: "vcaMixer.out", module: "VCA MIXER", label: "Audio out", direction: "output", type: "audio" },
  { id: "eq.low", module: "EQ", label: "Low CV", direction: "input", type: "cv" },
  { id: "eq.mid", module: "EQ", label: "Mid CV", direction: "input", type: "cv" },
  { id: "eq.high", module: "EQ", label: "High CV", direction: "input", type: "cv" },
  { id: "eq.lowFrequency", module: "EQ", label: "Low crossover CV", direction: "input", type: "cv" },
  { id: "eq.highFrequency", module: "EQ", label: "High crossover CV", direction: "input", type: "cv" },
  { id: "distortion.drive", module: "DISTORTION", label: "Drive CV", direction: "input", type: "cv" },
  { id: "distortion.mix", module: "DISTORTION", label: "Mix CV", direction: "input", type: "cv" },
  { id: "chorus.rate", module: "CHORUS", label: "Rate CV", direction: "input", type: "cv" },
  { id: "chorus.mix", module: "CHORUS", label: "Mix CV", direction: "input", type: "cv" },
  { id: "phaser.rate", module: "PHASER", label: "Rate CV", direction: "input", type: "cv" },
  { id: "phaser.mix", module: "PHASER", label: "Mix CV", direction: "input", type: "cv" },
  { id: "delay.time", module: "DELAY", label: "Time CV", direction: "input", type: "cv" },
  { id: "delay.feedback", module: "DELAY", label: "Feedback CV", direction: "input", type: "cv" },
  { id: "delay.mix", module: "DELAY", label: "Mix CV", direction: "input", type: "cv" },
  { id: "reverb.room", module: "REVERB", label: "Room CV", direction: "input", type: "cv" },
  { id: "reverb.mix", module: "REVERB", label: "Mix CV", direction: "input", type: "cv" },
  { id: "gate.depth", module: "GATE", label: "Depth CV", direction: "input", type: "cv" },
  { id: "output.level", module: "OUTPUT", label: "Master CV", direction: "input", type: "cv" },
  { id: "output.in", module: "OUTPUT", label: "Audio in", direction: "input", type: "audio" },
  { id: "vco2.out", module: "VCO 2", label: "Audio out", direction: "output", type: "audio" },
  { id: "vco2.pitch", module: "VCO 2", label: "1V/oct", direction: "input", type: "cv" },
  { id: "drums.out", module: "DRUMS", label: "Audio out", direction: "output", type: "audio" },
  { id: "drums.gate.in", module: "DRUMS", label: "Master gate", direction: "input", type: "gate" },
  { id: "drums.gate", module: "DRUMS", label: "Master gate", direction: "output", type: "gate" },
  { id: "drums.accent.in", module: "DRUMS", label: "Accent gate", direction: "input", type: "gate" },
  { id: "drums.accent.out", module: "DRUMS", label: "Accent gate", direction: "output", type: "gate" },
  ...Object.entries({ kick: "Kick", snare: "Snare", closedHat: "Closed hi-hat", openHat: "Open hi-hat" }).map(([name, label]) => ({
    id: `drums.${name}.gate`, module: "DRUMS", label: `${label} gate`, direction: "output", type: "gate",
  })),
  ...Object.entries({ kick: "Kick", snare: "Snare", closedHat: "Closed hi-hat", openHat: "Open hi-hat" }).map(([name, label]) => ({
    id: `drums.${name}.out`, module: "DRUMS", label: `${label} audio`, direction: "output", type: "audio",
  })),
  ...["lfo2", "lfo3"].map(id =>
    ({ id: `${id}.cv`, module: id.toUpperCase(), label: "CV out", direction: "output", type: "cv" })),
  ...["vcf2", "vcf3"].flatMap(id => [
    { id: `${id}.in`, module: id.toUpperCase(), label: "Audio in", direction: "input", type: "audio" },
    { id: `${id}.out`, module: id.toUpperCase(), label: "Audio out", direction: "output", type: "audio" },
    { id: `${id}.cutoff`, module: id.toUpperCase(), label: "Cutoff CV", direction: "input", type: "cv" },
    { id: `${id}.resonance`, module: id.toUpperCase(), label: "Resonance CV", direction: "input", type: "cv" },
  ]),
];

const portById = new Map(patchPorts.map(port => [port.id, port]));
const allowedConnections = new Set([
  "vco.out>mixer.in", "sub.out>mixer.in", "noise.out>mixer.in", "molecule.out>mixer.in",
  "molecule.atoms.out>mixer.in", "molecule.peaks.out>mixer.in", "molecule.background.out>mixer.in",
  "mixer.out>env.in", "env.out>vcf.in", "env.out>vca.in",
  "vcf.out>vca.in", "vca.out>output.in",
  "seq.pitch>vco.pitch", "seq.gate>env.gate",
  "tempo.clock>env.gate",
  "lfo.cv>vco.pitch", "lfo.cv>vcf.cutoff",
  "lfo.cv>vca.level",
  "env.cv>vcf.cutoff", "env.cv>vca.level",
  ...["lfo.cv", "env.cv"].flatMap(source =>
    ["eq.low", "eq.mid", "eq.high", "distortion.drive", "vcf.resonance", "output.level",
      "eq.lowFrequency", "eq.highFrequency", "distortion.mix", "chorus.rate", "chorus.mix",
      "phaser.rate", "phaser.mix", "delay.time", "delay.feedback", "delay.mix",
      "reverb.room", "reverb.mix", "gate.depth"]
      .map(target => `${source}>${target}`)),
  "env.cv>lfo.rate",
  ...["attack", "decay", "sustain", "release"].map(parameter => `env.cv>env.${parameter}`),
  "vco2.out>mixer.in", "seq.pitch>vco2.pitch",
  ...["vcf2", "vcf3"].flatMap(id =>
    [`env.out>${id}.in`, `${id}.out>vca.in`]),
  "vcf.out>vcf2.in", "vcf.out>vcf3.in", "vcf2.out>vcf3.in",
  ...["lfo.cv", "lfo2.cv", "lfo3.cv", "env.cv"].flatMap(source =>
    ["vcf2.cutoff", "vcf2.resonance", "vcf3.cutoff", "vcf3.resonance"]
      .map(target => `${source}>${target}`)),
  ...["lfo2.cv", "lfo3.cv"].flatMap(source =>
    ["vco.pitch", "vco2.pitch", "vcf.cutoff", "vca.level",
      "eq.low", "eq.mid", "eq.high", "distortion.drive", "vcf.resonance", "output.level",
      "eq.lowFrequency", "eq.highFrequency", "distortion.mix", "chorus.rate", "chorus.mix",
      "phaser.rate", "phaser.mix", "delay.time", "delay.feedback", "delay.mix",
      "reverb.room", "reverb.mix", "gate.depth"].map(target => `${source}>${target}`)),
  "lfo.cv>vco2.pitch",
  "drums.out>output.in",
  ...["kick", "snare", "closedHat", "openHat"].map(name => `drums.${name}.out>output.in`),
  ...mixerSources.flatMap(source => mixerInputs.map(target => `${source}>${target}`)),
  ...[...mixerSources, "mixer.out", "env.out"].flatMap(source =>
    additionalVcaInputs.map(target => `${source}>${target}`)),
  ...additionalVcaOutputs.flatMap(source =>
    ["env.in", "vcf.in", "vcf2.in", "vcf3.in", "vca.in", "output.in"]
      .map(target => `${source}>${target}`)),
  "mixer.out>output.in",
  ...["lfo.cv", "lfo2.cv", "lfo3.cv", "env.cv"].flatMap(source =>
    extraCvPorts.map(target => `${source}>${target.id}`)),
  ...["lfo.cv", "lfo2.cv", "lfo3.cv"].map(source => `${source}>lfo.rate`),
  ...["lfo.cv", "lfo2.cv", "lfo3.cv"].flatMap(source =>
    ["attack", "decay", "sustain", "release"].map(parameter => `${source}>env.${parameter}`)),
  ...["kick", "snare", "closedHat", "openHat"].map(name => `drums.${name}.gate>env.gate`),
  "drums.gate>env.gate",
  "tempo.clock>seq.gate.in", "drums.gate>seq.gate.in",
  "tempo.clock>drums.gate.in", "seq.gate>drums.gate.in",
  "drums.accent.out>env.gate",
  ...["seq.gate", "tempo.clock", "drums.gate", ...["kick", "snare", "closedHat", "openHat"]
    .map(name => `drums.${name}.gate`)].map(source => `${source}>drums.accent.in`),
]);
const throughModules = {
  "mixer.in": "mixer.out",
  ...Object.fromEntries(mixerInputs.map(input => [input, "mixer.out"])),
  "env.in": "env.out",
  "vcf.in": "vcf.out",
  "vcf2.in": "vcf2.out",
  "vcf3.in": "vcf3.out",
  "vca.in": "vca.out",
  "vca2.in": "vca2.out",
  "vca3.in": "vca3.out",
  ...Object.fromEntries(Array.from({ length: vcaMixerChannelCount }, (_, index) =>
    [`vcaMixer.ch${index + 1}.in`, "vcaMixer.out"])),
};

export const initialPatchCables = [
  { from: "vco.out", to: "mixer.in" },
  { from: "sub.out", to: "mixer.in" },
  { from: "noise.out", to: "mixer.in" },
  { from: "molecule.atoms.out", to: "mixer.in" },
  { from: "molecule.peaks.out", to: "mixer.in" },
  { from: "molecule.background.out", to: "mixer.in" },
  { from: "mixer.out", to: "env.in" },
  { from: "env.out", to: "vcf.in" },
  { from: "vcf.out", to: "vca.in" },
  { from: "vca.out", to: "output.in" },
  { from: "seq.pitch", to: "vco.pitch" },
  { from: "seq.gate", to: "env.gate" },
];

const moleculeSourceIds = [
  "molecule.atoms.out", "molecule.peaks.out", "molecule.background.out",
];
const extraCable = (from, to) => ({ from, to });
const moleculeOnly = layers => initialPatchCables.filter(cable =>
  !["vco.out", "sub.out", "noise.out"].includes(cable.from) &&
  (!moleculeSourceIds.includes(cable.from) || layers.includes(cable.from)));
const moleculeSummed = [
  ...initialPatchCables.filter(cable => !moleculeSourceIds.includes(cable.from)),
  extraCable("molecule.out", "mixer.in"),
];
const presetSettings = (waveform, filter, synth = {}, envelope = {}, acid = {}) => ({
  waveform,
  filter: { enabled: true, type: "lowpass", cutoff: 4200, q: 2, slope: -24, ...filter },
  synth: {
    ...synth,
    vco: { level: 1, octave: 0, semitone: 0, fine: 0, ...(synth.vco || {}) },
    vca: { level: 1, ...(synth.vca || {}) },
    lfo: { enabled: false, waveform: "triangle", rate: 0.5, depth: 0, target: "filter",
      ...(synth.lfo || {}) },
  },
  ...envelope,
  ...(Object.keys(acid).length ? { acid: { ...acid } } : {}),
});
const makePatchPreset = (id, name, source, cables, settings) => ({
  id, name, source, cables, settings,
});
const patchBase = [...initialPatchCables];

export const patchPresets = [
  makePatchPreset("classic", "Classic routing", "vco", patchBase,
    presetSettings("sawtooth", { cutoff: 7000, q: 1.2 })),
  makePatchPreset("acid-303", "Acid bass · ENV → VCF", "vco", [
    ...patchBase, extraCable("env.cv", "vcf.cutoff"),
  ], presetSettings("sawtooth", { cutoff: 700, q: 12 }, {}, {
    attack: 0.01, decay: 0.16, sustain: 0.25, release: 0.1,
  }, { enabled: true, amount: 0.58, decay: 0.18, accent: 0.45, slide: 0.06 })),
  makePatchPreset("lfo-filter", "LFO sweep · VCF", "vco", [
    ...patchBase, extraCable("lfo.cv", "vcf.cutoff"),
  ], presetSettings("sawtooth", { cutoff: 1300, q: 4 },
    { lfo: { enabled: true, waveform: "triangle", rate: 0.32, depth: 0.28 } })),
  makePatchPreset("env-filter", "ADSR pluck · VCF", "vco", [
    ...patchBase, extraCable("env.cv", "vcf.cutoff"),
  ], presetSettings("triangle", { cutoff: 1100, q: 5 }, {}, {
    attack: 0.01, decay: 0.28, sustain: 0.12, release: 0.16,
  }, { enabled: true, amount: 0.72, decay: 0.25, accent: 0.3, slide: 0.04 })),
  makePatchPreset("lfo-vibrato", "Vibrato · LFO → VCO", "vco", [
    ...patchBase, extraCable("lfo.cv", "vco.pitch"),
  ], presetSettings("sawtooth", { cutoff: 6500, q: 1.5 },
    { lfo: { enabled: true, waveform: "sine", rate: 5.2, depth: 0.045 } })),
  makePatchPreset("lfo-vca", "Tremolo · LFO → VCA", "vco", [
    ...patchBase, extraCable("lfo.cv", "vca.level"),
  ], presetSettings("pulse", { cutoff: 6800, q: 1.2 },
    { pulseWidth: 0.38, lfo: { enabled: true, waveform: "sine", rate: 4, depth: 0.42 } })),
  makePatchPreset("env-vca", "ADSR gate · VCA", "vco", [
    ...patchBase, extraCable("env.cv", "vca.level"),
  ], presetSettings("square", { cutoff: 5200, q: 1.5 }, {}, {
    attack: 0.01, decay: 0.32, sustain: 0.08, release: 0.22,
  })),
  makePatchPreset("sub-bass", "Sub bass · VCO + VCA", "vco", patchBase,
    presetSettings("square", { cutoff: 480, q: 4 }, { subLevel: 0.72 },
      { attack: 0.015, decay: 0.18, sustain: 0.5, release: 0.12 })),
  makePatchPreset("molecule-filter", "Molecule through VCF", "molecule", [
    ...patchBase, extraCable("env.cv", "vcf.cutoff"),
  ],
    presetSettings("sawtooth", { cutoff: 1800, q: 3 })),
  makePatchPreset("molecule-atoms", "Molecule · atoms", "molecule",
    moleculeOnly(["molecule.atoms.out"]),
    presetSettings("triangle", { cutoff: 2400, q: 2.5 })),
  makePatchPreset("molecule-peaks", "Molecule · IR peaks", "molecule",
    moleculeOnly(["molecule.peaks.out"]),
    presetSettings("sawtooth", { cutoff: 1700, q: 5 })),
  makePatchPreset("molecule-background", "Molecule · IR background", "molecule",
    moleculeOnly(["molecule.background.out"]),
    presetSettings("sine", { cutoff: 3200, q: 1.8 })),
  makePatchPreset("molecule-sum", "Molecule · all layers summed", "molecule",
    moleculeSummed, presetSettings("sawtooth", { cutoff: 2100, q: 3 })),
  makePatchPreset("molecule-env", "Molecule · ADSR sweep", "molecule", [
    ...patchBase, extraCable("env.cv", "vcf.cutoff"),
  ], presetSettings("sawtooth", { cutoff: 900, q: 7 }, {}, {
    attack: 0.02, decay: 0.7, sustain: 0.15, release: 0.4,
  }, { enabled: true, amount: 0.8, decay: 0.45, accent: 0.3, slide: 0.04 })),
  makePatchPreset("molecule-lfo", "Molecule · LFO filter", "molecule", [
    ...patchBase, extraCable("lfo.cv", "vcf.cutoff"),
  ], presetSettings("triangle", { cutoff: 1800, q: 4 },
    { lfo: { enabled: true, waveform: "sine", rate: 0.18, depth: 0.35 } })),
  makePatchPreset("molecule-vca", "Molecule · ADSR → VCA", "molecule", [
    ...patchBase, extraCable("env.cv", "vca.level"),
  ], presetSettings("triangle", { cutoff: 5000, q: 1.8 }, {}, {
    attack: 0.08, decay: 0.55, sustain: 0.28, release: 0.6,
  })),
  makePatchPreset("molecule-both", "Molecule + VCO · dual source", "both", [
    ...patchBase, extraCable("env.cv", "vcf.cutoff"),
    extraCable("lfo.cv", "vcf.cutoff"),
  ], presetSettings("sawtooth", { cutoff: 1500, q: 5 },
    { subLevel: 0.28, lfo: { enabled: true, waveform: "triangle", rate: 0.24, depth: 0.2 } })),
  makePatchPreset("molecule-mod", "Molecule · ADSR + LFO + VCA", "molecule", [
    ...patchBase, extraCable("env.cv", "vcf.cutoff"),
    extraCable("lfo.cv", "vcf.cutoff"), extraCable("env.cv", "vca.level"),
  ], presetSettings("sawtooth", { cutoff: 1200, q: 6 },
    { lfo: { enabled: true, waveform: "triangle", rate: 0.22, depth: 0.22 } }, {
      attack: 0.03, decay: 0.45, sustain: 0.2, release: 0.35,
    }, { enabled: true, amount: 0.7, decay: 0.4, accent: 0.35, slide: 0.05 })),
];

export function hasPatchCable(cables, from, to) {
  return cables.some(cable => cable.from === from && cable.to === to);
}

export function randomPatchCables(source, random = Math.random) {
  if (!["vco", "molecule", "both"].includes(source)) throw new Error("Invalid patch source.");
  // Gradi modularni lanac, zatim dodaje samo mali slučajni skup dopuštenih CV veza.
  const cables = [];
  if (source !== "molecule") {
    cables.push(extraCable("vco.out", "vcaMixer.ch1.in"));
    if (random() < 0.5) cables.push(extraCable("sub.out", "vcaMixer.ch2.in"));
    if (random() < 0.5) cables.push(extraCable("noise.out", "vcaMixer.ch3.in"));
  }
  cables.push(extraCable("molecule.out", "vcaMixer.ch4.in"),
    extraCable("vcaMixer.out", "env.in"), extraCable("vca.out", "mixer.ch1.in"),
    extraCable("seq.audio", "mixer.ch2.in"), extraCable("drums.out", "mixer.ch3.in"),
    extraCable("mixer.out", "output.in"),
    extraCable("seq.gate", "env.gate"));
  if (source !== "molecule") cables.push(extraCable("seq.pitch", "vco.pitch"));
  cables.push(extraCable("env.out", "vcf.in"));
  let filterOutput = "vcf.out";
  for (const id of ["vcf2", "vcf3"]) {
    if (random() < 0.5) {
      cables.push(extraCable(filterOutput, `${id}.in`));
      filterOutput = `${id}.out`;
    }
  }
  cables.push(extraCable(filterOutput, "vca.in"));
  for (const connection of allowedConnections) {
    const [from, to] = connection.split(">");
    if ((from === "lfo.cv" || from === "env.cv") && random() < 0.08 && cables.length < 32) {
      cables.push(extraCable(from, to));
    }
  }
  return validatePatchCables(cables);
}

export function defaultPatchCables(source, random = Math.random) {
  return randomPatchCables(source, random);
}

export function validatePatchPattern(pattern) {
  if (!pattern || typeof pattern !== "object" || Array.isArray(pattern) ||
      pattern.format !== "chem-music-studio-patch" || pattern.version !== 1 ||
      Object.keys(pattern).some(key => !["format", "version", "cables"].includes(key))) {
    throw new Error("Invalid patch cable pattern.");
  }
  return { format: pattern.format, version: 1, cables: validatePatchCables(pattern.cables) };
}

export function validatePatchCables(cables) {
  if (!Array.isArray(cables) || cables.length > 32) {
    throw new Error("Patchbay can contain at most 32 cables.");
  }
  const seen = new Set();
  const inputCounts = new Map();
  const validated = cables.map(cable => {
    if (!cable || typeof cable !== "object" || Array.isArray(cable) ||
        Object.keys(cable).length !== 2 ||
        typeof cable.from !== "string" || typeof cable.to !== "string") {
      throw new Error("Invalid patch cable.");
    }
    const key = `${cable.from}>${cable.to}`;
    if (!allowedConnections.has(key) || seen.has(key)) {
      throw new Error(`Invalid or duplicate connection: ${key}.`);
    }
    seen.add(key);
    const destination = portById.get(cable.to);
    const count = (inputCounts.get(cable.to) || 0) + 1;
    if (count > (destination.type === "cv" || cable.to === "mixer.in" || cable.to === "output.in" ? 8 : 1)) {
      throw new Error(`Input ${cable.to} already has the maximum number of cables.`);
    }
    inputCounts.set(cable.to, count);
    return { from: cable.from, to: cable.to };
  });
  if (hasPatchCable(validated, "seq.gate", "drums.gate.in") &&
      hasPatchCable(validated, "drums.gate", "seq.gate.in")) {
    throw new Error("Sequencer gate feedback loops are not allowed.");
  }
  // DFS obilazak audio grana otkriva povratne petlje kroz module.
  const routes = new Map();
  for (const [from, to] of Object.entries(throughModules)) routes.set(from, [to]);
  for (const { from, to } of validated) {
    if (portById.get(from).type !== "audio") continue;
    if (!routes.has(from)) routes.set(from, []);
    routes.get(from).push(to);
  }
  const active = new Set();
  const finished = new Set();
  const visit = node => {
    if (active.has(node)) throw new Error("Audio feedback loops are not allowed.");
    if (finished.has(node)) return;
    active.add(node);
    for (const next of routes.get(node) || []) visit(next);
    active.delete(node);
    finished.add(node);
  };
  for (const node of routes.keys()) visit(node);
  return validated;
}

export function hasModularAudioPath(cables, source = "all") {
  const routes = new Map();
  for (const { from, to } of cables) {
    const source = portById.get(from);
    if (source.type !== "audio") continue;
    if (!routes.has(from)) routes.set(from, []);
    routes.get(from).push(to);
  }
  const vcoSources = ["vco.out", "vco2.out", "sub.out", "noise.out"];
  const moleculeSources = ["molecule.out",
    "molecule.atoms.out", "molecule.peaks.out", "molecule.background.out"];
  const pending = portById.get(source)?.type === "audio" ? [source] : source === "vco" ? vcoSources :
    source === "molecule" ? moleculeSources :
      [...vcoSources, ...moleculeSources, "seq.audio"];
  const visited = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (current === "output.in") return true;
    if (visited.has(current)) continue;
    visited.add(current);
    pending.push(...(routes.get(current) || []));
    if (throughModules[current]) pending.push(throughModules[current]);
  }
  return false;
}
