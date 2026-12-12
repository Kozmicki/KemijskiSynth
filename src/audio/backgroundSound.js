import { irFrequency } from "./irSounds.js";

export function backgroundVoices(bins = []) {
  // Pozadinsku IR krivulju pretvara u glasove proporcionalne jačini svakog binda.
  return bins.map(bin => ({ frequency: irFrequency(bin.wavenumber), strength: bin.strength }));
}
