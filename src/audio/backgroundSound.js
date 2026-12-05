import { irFrequency } from "./irSounds.js";

export function backgroundVoices(bins = []) {
  return bins.map(bin => ({ frequency: irFrequency(bin.wavenumber), strength: bin.strength }));
}
