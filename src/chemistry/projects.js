import { initialAudioSettings } from "../audio/audioEngine.js";
import { parseFormula } from "./formulas.js";

const ranges = {
  "master": [0, 1], "attack": [0.01, 3], "decay": [0.01, 3], "sustain": [0, 1],
  "release": [0.01, 3], "duration": [1, 60], "bpm": [0, 300],
  "acid.decay": [0.03, 2], "acid.slide": [0, 0.3],
  "filter.cutoff": [40, 18000], "filter.q": [0.1, 20],
  "fx.chorus.rate": [0.1, 8], "fx.phaser.rate": [0.1, 8], "fx.delay.time": [0.05, 1.5],
  "fx.delay.feedback": [0, 0.85], "fx.reverb.room": [0, 0.95], "fx.gate.division": [1, 4],
};

function validateAudio(value, reference, path = "") {
  if (typeof reference === "number") {
    const [min, max] = ranges[path] || (path.endsWith(".pan") ? [-1, 1] : [0, 1]);
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
      throw new Error(`Nevaljana audio postavka: ${path}.`);
    }
    if ((path === "duration" || path === "bpm") && !Number.isInteger(value)) {
      throw new Error(`Postavka ${path} mora biti cijeli broj.`);
    }
    if (path === "fx.gate.division" && ![1, 2, 4].includes(value)) throw new Error("Nevaljan ritam gatea.");
    return value;
  }
  if (typeof reference === "boolean") {
    if (typeof value !== "boolean") throw new Error(`Nevaljana audio postavka: ${path}.`);
    return value;
  }
  if (typeof reference === "string") {
    const choices = path === "mode" ? ["spectrum", "melody"] :
      path === "waveform" ? ["sine", "triangle", "square", "sawtooth"] :
      path === "filter.type" ? ["lowpass", "highpass", "bandpass", "notch"] : [];
    if (!choices.includes(value)) throw new Error(`Nevaljana audio postavka: ${path}.`);
    return value;
  }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !Object.hasOwn(reference, key)) ||
      Object.keys(reference).some(key => !Object.hasOwn(value, key))) {
    throw new Error(`Nedostaju ili nisu valjane audio postavke: ${path || "audio"}.`);
  }
  return Object.fromEntries(Object.entries(reference).map(([key, child]) =>
    [key, validateAudio(value[key], child, path ? `${path}.${key}` : key)]));
}

export function validateProject(project) {
  if (!project || typeof project !== "object" || project.version !== 1 ||
      typeof project.formula !== "string" || project.formula.length > 2000 ||
      !(project.spectrumId === null || typeof project.spectrumId === "string")) {
    throw new Error("Datoteka nije valjan Kemijski Synth projekt verzije 1.");
  }
  if (project.formula.trim()) parseFormula(project.formula);
  if (project.spectrumId !== null &&
      !/^(?:nist:[^/\\:]+\.jdx|custom:[a-f0-9]{64})$/i.test(project.spectrumId)) {
    throw new Error("Nevaljan identifikator spektra u projektu.");
  }
  const audio = project.audio;
  if (!audio || typeof audio !== "object" || Array.isArray(audio)) {
    throw new Error("Nedostaju audio postavke.");
  }
  const migratedAudio = { ...audio };
  if (!Object.hasOwn(migratedAudio, "mode")) migratedAudio.mode = initialAudioSettings.mode;
  if (!Object.hasOwn(migratedAudio, "acid")) migratedAudio.acid = { ...initialAudioSettings.acid };
  return {
    version: 1, formula: project.formula, spectrumId: project.spectrumId,
    audio: validateAudio(migratedAudio, initialAudioSettings),
  };
}
