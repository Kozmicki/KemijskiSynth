import { atomVoices } from "./atomSounds.js";
import { irFrequency } from "./irSounds.js";

const scale = [0, 2, 3, 5, 7, 8, 10];
const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

function makeSequencerPattern(id, name, notes, accents, slides, enabled = null, length = notes.length) {
  const accentSteps = new Set(accents);
  const slideSteps = new Set(slides);
  const enabledSteps = enabled && new Set(enabled);
  return {
    id, name, length,
    // Obrazac se razmota na 32 koraka; enabled i note nasljeđuju ponavljani izvorni slijed.
    steps: Array.from({ length: 32 }, (_, index) => {
      const step = index % notes.length;
      return {
        enabled: index < length && (!enabledSteps || enabledSteps.has(step)),
        note: notes[step],
        accent: accentSteps.has(step),
        slide: slideSteps.has(step),
      };
    }),
  };
}

export const sequencerPatterns = [
  makeSequencerPattern("acid", "Acid bass · 16 steps",
    [0, 0, 7, 0, 3, 0, 7, 10, 0, 0, 7, 0, 3, 0, 7, 5],
    [0, 4, 8, 12], [7, 15]),
  makeSequencerPattern("arpeggio", "Arpeggio · 8 steps",
    [0, 3, 7, 12, 7, 3, 10, 7], [0, 4], [3, 7]),
  makeSequencerPattern("pulse", "Slow pulse · 16 steps",
    [0, 0, 7, 0, 3, 0, 10, 0, 0, 0, 7, 0, 12, 0, 5, 0],
    [0, 8], [], [0, 4, 8, 12]),
  makeSequencerPattern("four-floor", "Four on the floor · 16 steps",
    [0, 0, 7, 0, 5, 0, 7, 0, 0, 0, 10, 0, 7, 0, 5, 0],
    [0, 4, 8, 12], [], [0, 4, 8, 12]),
  makeSequencerPattern("offbeat", "Offbeat · 16 steps",
    [0, 0, 7, 0, 3, 0, 10, 0, 5, 0, 7, 0, 12, 0, 5, 0],
    [2, 6, 10, 14], [6, 14], [2, 6, 10, 14]),
  makeSequencerPattern("euclidean-five", "Euclidean 5/16 · 16 steps",
    [0, 3, 7, 10, 12, 10, 7, 3, 0, 3, 7, 10, 12, 10, 7, 3],
    [0, 6, 12], [9], [0, 3, 6, 9, 12]),
  makeSequencerPattern("euclidean-seven", "Euclidean 7/16 · 16 steps",
    [0, 3, 5, 7, 10, 12, 10, 7, 5, 3, 0, 3, 5, 7, 10, 12],
    [0, 4, 8, 12], [6, 13], [0, 2, 4, 6, 9, 11, 13]),
  makeSequencerPattern("syncopated", "Syncopated acid · 16 steps",
    [0, 0, 7, 10, 3, 0, 5, 7, 0, 10, 7, 3, 12, 0, 5, 7],
    [0, 6, 10, 14], [3, 11, 15], [0, 2, 3, 6, 8, 10, 11, 14]),
  makeSequencerPattern("mother-32", "Mother-style · 32 steps",
    [0, 0, 7, 3, 10, 7, 5, 12, 0, 3, 7, 10, 12, 10, 7, 5],
    [0, 4, 8, 12], [3, 7, 11, 15], null, 32),
  makeSequencerPattern("three-three-two", "3-3-2 · 24 steps",
    [0, 0, 7, 0, 3, 0, 10, 0], [0, 3, 6], [2, 7], null, 24),
  makeSequencerPattern("sparse", "Sparse groove · 16 steps",
    [0, 3, 7, 10, 12, 10, 7, 5, 3, 0, 5, 7, 10, 12, 7, 3],
    [0, 8], [5, 13], [0, 5, 8, 13]),
  makeSequencerPattern("minor-walk", "Minor walk · 16 steps",
    [0, 3, 5, 7, 10, 12, 10, 7, 5, 3, 0, 3, 5, 7, 10, 7],
    [0, 4, 8, 12], [7, 15]),
  makeSequencerPattern("octave-leaps", "Octave leaps · 8 steps",
    [0, 12, 7, 19, 12, 7, 3, 0], [0, 4], [3, 7]),
  makeSequencerPattern("minor-arp", "Minor arpeggio · 8 steps",
    [0, 3, 7, 10, 12, 10, 7, 3], [0, 4], [3, 7]),
  makeSequencerPattern("rolling", "Rolling bass · 16 steps",
    [0, 0, 3, 7, 0, 5, 7, 10, 0, 0, 5, 10, 7, 5, 3, 7],
    [0, 4, 8, 12], [3, 7, 11, 15]),
  makeSequencerPattern("rest-slide", "Rests and slide · 16 steps",
    [0, 0, 7, 0, 3, 0, 10, 0, 5, 0, 7, 0, 12, 0, 5, 0],
    [0, 8], [3, 7, 11, 15], [0, 2, 6, 8, 10, 14]),
  makeSequencerPattern("long-arc", "Long arc · 32 steps",
    [0, 3, 5, 7, 10, 12, 10, 7, 5, 3, 0, 3, 7, 10, 12, 7],
    [0, 8], [7, 15], null, 32),
];

function musicalPitch(frequency) {
  let midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  while (midi < 48) midi += 12;
  while (midi > 72) midi -= 12;
  // Najbliži je MIDI ton ograničen na dvije oktave i definiranu ljestvicu.
  const candidates = Array.from({ length: 25 }, (_, index) => 48 + index)
    .filter(note => scale.includes(note % 12));
  const note = candidates.reduce((best, candidate) =>
    Math.abs(candidate - midi) < Math.abs(best - midi) ? candidate : best);
  return { frequency: 440 * 2 ** ((note - 69) / 12),
    note: `${names[note % 12]}${Math.floor(note / 12) - 1}` };
}

export function melodySequence(counts, spectrum, settings, molecules = [counts]) {
  const peaks = spectrum?.peaks || [];
  const solo = Object.values(settings.layers).some(layer => layer.enabled && layer.solo);
  const audible = name => settings.layers[name].enabled && (!solo || settings.layers[name].solo);
  if (audible("peaks") && peaks.length) {
    return { layer: "peaks", notes: [...peaks].sort((a, b) => a.wavenumber - b.wavenumber)
      .map(peak => ({ ...musicalPitch(irFrequency(peak.wavenumber)),
        kind: "peak", wavenumber: peak.wavenumber, strength: peak.strength })) };
  }
  if (audible("atoms")) {
    atomVoices(counts);
    return { layer: "atoms", notes: molecules.flatMap(molecule => atomVoices(molecule)).map(voice => ({
      ...musicalPitch(voice.frequency), kind: "atom", symbol: voice.symbol, strength: voice.strength,
    })) };
  }
  return { layer: "atoms", notes: [] };
}

export function sequencerNote(step, index) {
  const midi = 36 + step.note;
  return {
    frequency: 440 * 2 ** ((midi - 69) / 12),
    note: `${names[midi % 12]}${Math.floor(midi / 12) - 1}`,
    kind: "step",
    step: index,
    enabled: step.enabled,
    accent: step.accent,
    slide: step.slide,
    strength: 1,
  };
}

export function sequencerSequence(sequencer) {
  return {
    kind: "sequencer",
    layer: "atoms",
    notes: sequencer.steps.slice(0, sequencer.length).map(sequencerNote),
  };
}

export function melodyDuration(sequence, bpm) {
  if (!sequence.notes.some(note => note.enabled !== false)) {
    throw new Error(sequence.kind === "sequencer"
      ? "Enable at least one sequencer step."
      : "Enable IR peaks or atoms for the melody.");
  }
  if (bpm === 0) throw new Error("Set BPM above 0 to export.");
  const duration = sequence.notes.length * 30 / bpm;
  if (duration > 60) throw new Error("Melody exceeds 60 seconds. Increase BPM for WAV export.");
  return duration;
}
