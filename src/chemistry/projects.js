import { initialAudioSettings } from "../audio/audioEngine.js";
import { validatePatchCables } from "../audio/patchbay.js";
import { parseMoleculeFormulas } from "./formulas.js";

const ranges = {
  "master": [0, 1], "attack": [0.01, 3], "decay": [0.01, 3], "sustain": [0, 1],
  "drumAccentVolume": [0, 2],
  "release": [0.01, 3], "duration": [1, 60], "bpm": [0, 300],
  "acid.decay": [0.03, 2], "acid.slide": [0, 0.3],
  "filter.cutoff": [40, 18000], "filter.q": [0.1, 20], "filter.slope": [-48, -12],
  "synth.pulseWidth": [0.05, 0.95], "synth.subLevel": [0, 1], "synth.noiseLevel": [0, 1],
  "synth.portamento": [0, 0.5], "synth.filterEnvelope.amount": [0, 1],
  "synth.filterEnvelope.attack": [0.01, 3], "synth.filterEnvelope.decay": [0.01, 3],
  "synth.filterEnvelope.sustain": [0, 1], "synth.filterEnvelope.release": [0.01, 3],
  "synth.vco.level": [0, 1], "synth.vco.octave": [-3, 3],
  "synth.vco.semitone": [-12, 12], "synth.vco.fine": [-100, 100],
  "synth.vca.level": [0, 1],
  "modules.vco2.octave": [-3, 3], "modules.vco2.semitone": [-12, 12],
  "modules.vco2.fine": [-100, 100], "modules.vco2.pulseWidth": [0.05, 0.95],
  "modules.lfo2.rate": [0.05, 20], "modules.lfo3.rate": [0.05, 20],
  "modules.vcf2.cutoff": [40, 18000], "modules.vcf3.cutoff": [40, 18000],
  "modules.vcf2.q": [0.1, 20], "modules.vcf3.q": [0.1, 20],
  "modules.vcf2.slope": [-48, -12], "modules.vcf3.slope": [-48, -12],
  "synth.lfo.rate": [0.05, 20], "synth.lfo.depth": [0, 1],
  "eq.low": [-18, 18], "eq.mid": [-18, 18], "eq.high": [-18, 18],
  "eq.lowFrequency": [40, 950], "eq.highFrequency": [1000, 12000],
  "sequencer.length": [1, 32],
  "fx.chorus.rate": [0.1, 8], "fx.phaser.rate": [0.1, 8], "fx.delay.time": [0.05, 1.5],
  "fx.delay.feedback": [0, 0.85], "fx.reverb.room": [0, 0.95], "fx.gate.division": [1, 4],
};

function validateAudio(value, reference, path = "") {
  if (path === "patchbay.cables") return validatePatchCables(value);
  if (Array.isArray(reference)) {
    if (!Array.isArray(value) || value.length !== reference.length) {
      throw new Error(`Invalid number of settings: ${path}.`);
    }
    return value.map((child, index) => validateAudio(child, reference[index], `${path}[${index}]`));
  }
  if (typeof reference === "number") {
    const [min, max] = ranges[path] || (/^sequencer\.steps\[\d+\]\.note$/.test(path)
      ? [0, 24] : path.endsWith(".pan") ? [-1, 1] :
        /^mixer\.(?:channels\[\d+\]\.)?gain$/.test(path) ? [0, 2] : [0, 1]);
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
      throw new Error(`Invalid audio setting: ${path}.`);
    }
    if ((path === "duration" || path === "bpm" || path === "sequencer.length" ||
        path === "synth.vco.octave" || path === "synth.vco.semitone" ||
        path === "modules.vco2.octave" || path === "modules.vco2.semitone" ||
        /^sequencer\.steps\[\d+\]\.note$/.test(path)) && !Number.isInteger(value)) {
      throw new Error(`Setting ${path} must be an integer.`);
    }
    if (path === "fx.gate.division" && ![1, 2, 4].includes(value)) throw new Error("Invalid gate rhythm.");
    if (["filter.slope", "modules.vcf2.slope", "modules.vcf3.slope"].includes(path) &&
        ![-12, -24, -48].includes(value)) throw new Error("Invalid filter slope.");
    return value;
  }
  if (typeof reference === "boolean") {
    if (typeof value !== "boolean") throw new Error(`Invalid audio setting: ${path}.`);
    return value;
  }
  if (typeof reference === "string") {
    const choices = path === "mode" ? ["spectrum", "melody", "sequencer", "modular"] :
      path === "waveform" ? ["sine", "triangle", "square", "sawtooth", "pulse"] :
      path === "synth.lfo.waveform" ? ["sine", "triangle", "square", "sawtooth"] :
      path === "modules.vco2.waveform" ? ["sine", "triangle", "square", "sawtooth", "pulse"] :
      /^modules\.lfo[23]\.waveform$/.test(path) ? ["sine", "triangle", "square", "sawtooth"] :
      path === "synth.noiseType" ? ["white", "pink", "brown"] :
      path === "synth.lfo.target" ? ["filter", "pitch"] :
      path === "patchbay.source" ? ["vco", "molecule", "both"] :
      ["filter.type", "modules.vcf2.type", "modules.vcf3.type"].includes(path) ? ["lowpass", "highpass", "bandpass", "notch", "lowshelf", "highshelf", "peaking", "allpass"] : [];
    if (!choices.includes(value)) throw new Error(`Invalid audio setting: ${path}.`);
    return value;
  }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !Object.hasOwn(reference, key)) ||
      Object.keys(reference).some(key => !Object.hasOwn(value, key))) {
    throw new Error(`Missing or invalid audio settings: ${path || "audio"}.`);
  }
  return Object.fromEntries(Object.entries(reference).map(([key, child]) =>
    [key, validateAudio(value[key], child, path ? `${path}.${key}` : key)]));
}

export function validateProject(project) {
  if (!project || typeof project !== "object" || project.version !== 1 ||
      typeof project.formula !== "string" || project.formula.length > 2000 ||
      (project.moleculeName !== undefined && (typeof project.moleculeName !== "string" || project.moleculeName.length > 200)) ||
      !(project.spectrumId === null || typeof project.spectrumId === "string")) {
    throw new Error("File is not a valid Chem Music Studio live version 1 project.");
  }
  if (project.formula.trim()) parseMoleculeFormulas(project.formula);
  if (project.spectrumId !== null &&
      !/^(?:nist:[^/\\:]+\.jdx|custom:[a-f0-9]{64})$/i.test(project.spectrumId)) {
    throw new Error("Invalid spectrum identifier in project.");
  }
  const audio = project.audio;
  if (!audio || typeof audio !== "object" || Array.isArray(audio)) {
    throw new Error("Missing audio settings.");
  }
  const migratedAudio = { ...audio };
  // Stariji projekti nadopunjuju se zadanim dijelovima; time se očekivana struktura čuva bez mijenjanja validiranih polja.
  if (Array.isArray(migratedAudio.patchbay?.cables) &&
      migratedAudio.patchbay.cables.some(cable =>
        typeof cable?.to === "string" && /^mixer\.ch(?:9|1[0-6])\./.test(cable.to))) {
    throw new Error("This project uses mixer channels 9–16 and cannot be opened in the 8-channel mixer.");
  }
  if (!Object.hasOwn(migratedAudio, "modules")) migratedAudio.modules = structuredClone(initialAudioSettings.modules);
  else if (migratedAudio.modules && typeof migratedAudio.modules === "object" && !Array.isArray(migratedAudio.modules)) {
    migratedAudio.modules = { ...migratedAudio.modules };
    for (const id of ["vca2", "vca3", "vcaMixer"]) {
      if (!Object.hasOwn(migratedAudio.modules, id)) migratedAudio.modules[id] = structuredClone(initialAudioSettings.modules[id]);
      else if (migratedAudio.modules[id] && typeof migratedAudio.modules[id] === "object" &&
          !Array.isArray(migratedAudio.modules[id])) {
        migratedAudio.modules[id] = { ...initialAudioSettings.modules[id], ...migratedAudio.modules[id] };
      }
    }
  }
  if (!Object.hasOwn(migratedAudio, "drums")) migratedAudio.drums = structuredClone(initialAudioSettings.drums);
  if (!Object.hasOwn(migratedAudio, "drumLevels")) migratedAudio.drumLevels = structuredClone(initialAudioSettings.drumLevels);
  if (!Object.hasOwn(migratedAudio, "drumAccents")) migratedAudio.drumAccents = [...initialAudioSettings.drumAccents];
  if (!Object.hasOwn(migratedAudio, "drumAccentVolume")) migratedAudio.drumAccentVolume = initialAudioSettings.drumAccentVolume;
  if (!Object.hasOwn(migratedAudio, "mixer")) migratedAudio.mixer = structuredClone(initialAudioSettings.mixer);
  else if (migratedAudio.mixer && Array.isArray(migratedAudio.mixer.channels) &&
      migratedAudio.mixer.channels.length === 16) {
    const extras = migratedAudio.mixer.channels.slice(8);
    const used = extras.some((channel, index) => {
      const validated = validateAudio(channel, initialAudioSettings.mixer.channels[0], `mixer.channels[${index + 8}]`);
      return validated.gain !== 1 || validated.level !== 1 || validated.pan !== 0;
    });
    if (used) throw new Error("This project uses mixer channels 9–16 and cannot be opened in the 8-channel mixer.");
    migratedAudio.mixer = { ...migratedAudio.mixer, channels: migratedAudio.mixer.channels.slice(0, 8) };
  }
  if (!Object.hasOwn(migratedAudio, "mode")) migratedAudio.mode = initialAudioSettings.mode;
  if (!Object.hasOwn(migratedAudio, "acid")) migratedAudio.acid = { ...initialAudioSettings.acid };
  if (!Object.hasOwn(migratedAudio, "synth")) migratedAudio.synth = structuredClone(initialAudioSettings.synth);
  else if (migratedAudio.synth && typeof migratedAudio.synth === "object" && !Array.isArray(migratedAudio.synth)) {
    migratedAudio.synth = { ...migratedAudio.synth };
    for (const [key, value] of Object.entries(initialAudioSettings.synth)) {
      if (!Object.hasOwn(migratedAudio.synth, key)) migratedAudio.synth[key] = structuredClone(value);
    }
    for (const key of ["lfo", "vco", "vca", "filterEnvelope"]) {
      if (migratedAudio.synth[key] && typeof migratedAudio.synth[key] === "object" &&
          !Array.isArray(migratedAudio.synth[key])) {
        migratedAudio.synth[key] = { ...initialAudioSettings.synth[key], ...migratedAudio.synth[key] };
      }
    }
  }
  if (!Object.hasOwn(migratedAudio, "eq")) migratedAudio.eq = { ...initialAudioSettings.eq };
  if (!Object.hasOwn(migratedAudio, "sequencer")) {
    migratedAudio.sequencer = structuredClone(initialAudioSettings.sequencer);
  }
  if (!Object.hasOwn(migratedAudio, "patchbay")) {
    migratedAudio.patchbay = structuredClone(initialAudioSettings.patchbay);
  } else if (migratedAudio.patchbay && typeof migratedAudio.patchbay === "object" &&
      !Array.isArray(migratedAudio.patchbay)) {
    migratedAudio.patchbay = { ...migratedAudio.patchbay };
    if (!Object.hasOwn(migratedAudio.patchbay, "source")) migratedAudio.patchbay.source = "vco";
    if (!Object.hasOwn(migratedAudio.patchbay, "cables")) {
      migratedAudio.patchbay.cables = structuredClone(initialAudioSettings.patchbay.cables);
    }
  }
  if (migratedAudio.filter && typeof migratedAudio.filter === "object" &&
      !Array.isArray(migratedAudio.filter) && !Object.hasOwn(migratedAudio.filter, "slope")) {
    migratedAudio.filter = { ...migratedAudio.filter, slope: -12 };
  }
  return {
    version: 1, formula: project.formula, moleculeName: project.moleculeName ?? "", spectrumId: project.spectrumId,
    audio: validateAudio(migratedAudio, initialAudioSettings),
  };
}
