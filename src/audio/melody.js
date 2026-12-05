import { atomVoices } from "./atomSounds.js";
import { irFrequency } from "./irSounds.js";

const scale = [0, 2, 3, 5, 7, 8, 10];
const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

function musicalPitch(frequency) {
  let midi = Math.round(69 + 12 * Math.log2(frequency / 440));
  while (midi < 48) midi += 12;
  while (midi > 72) midi -= 12;
  const candidates = Array.from({ length: 25 }, (_, index) => 48 + index)
    .filter(note => scale.includes(note % 12));
  const note = candidates.reduce((best, candidate) =>
    Math.abs(candidate - midi) < Math.abs(best - midi) ? candidate : best);
  return { frequency: 440 * 2 ** ((note - 69) / 12),
    note: `${names[note % 12]}${Math.floor(note / 12) - 1}` };
}

export function melodySequence(counts, spectrum, settings) {
  const peaks = spectrum?.peaks || [];
  const solo = Object.values(settings.layers).some(layer => layer.enabled && layer.solo);
  const audible = name => settings.layers[name].enabled && (!solo || settings.layers[name].solo);
  if (audible("peaks") && peaks.length) {
    return { layer: "peaks", notes: [...peaks].sort((a, b) => a.wavenumber - b.wavenumber)
      .map(peak => ({ ...musicalPitch(irFrequency(peak.wavenumber)),
        kind: "peak", wavenumber: peak.wavenumber, strength: peak.strength })) };
  }
  if (audible("atoms")) {
    return { layer: "atoms", notes: atomVoices(counts).map(voice => ({
      ...musicalPitch(voice.frequency), kind: "atom", symbol: voice.symbol, strength: voice.strength,
    })) };
  }
  return { layer: "atoms", notes: [] };
}

export function melodyDuration(sequence, bpm) {
  if (!sequence.notes.length) throw new Error("Za melodiju uključite IR vrhove ili atome.");
  if (bpm === 0) throw new Error("Za izvoz melodije postavite BPM iznad 0.");
  const duration = sequence.notes.length * 30 / bpm;
  if (duration > 60) throw new Error("Melodija traje više od 60 sekundi. Povećajte BPM za WAV izvoz.");
  return duration;
}
