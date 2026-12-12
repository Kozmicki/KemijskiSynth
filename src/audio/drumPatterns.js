const tracks = ["kick", "snare", "closedHat", "openHat"];
const emptyAccents = () => Array(16).fill(false);
// Uobičajene pozicije bubnjeva (1–16) pretvaraju se u polje 16 booleans stupaca.
const pattern = steps => Object.fromEntries(tracks.map(name =>
  [name, Array.from({ length: 16 }, (_, index) => (steps[name] || []).includes(index + 1))]));

export const drumPatterns = [
  { id: "empty", name: "Empty", drums: pattern({}), accents: emptyAccents() },
  { id: "four-floor", name: "Four on the floor", drums: pattern({
    kick: [1, 5, 9, 13], snare: [5, 13], closedHat: [3, 7, 11, 15], openHat: [15],
  }), accents: emptyAccents() },
  { id: "breakbeat", name: "Breakbeat", drums: pattern({
    kick: [1, 7, 11], snare: [5, 13], closedHat: [1, 3, 5, 7, 9, 11, 13, 15], openHat: [12],
  }), accents: emptyAccents() },
];

export function validateDrumPattern(value) {
  if (!value || value.format !== "chem-music-studio-drums" || ![1, 2].includes(value.version) ||
      !value.drums || typeof value.drums !== "object" || Array.isArray(value.drums) ||
      Object.keys(value.drums).length !== tracks.length ||
      tracks.some(name => !Array.isArray(value.drums[name]) || value.drums[name].length !== 16 ||
        value.drums[name].some(step => typeof step !== "boolean")) ||
      (value.version === 2 && (!Array.isArray(value.accents) || value.accents.length !== 16 ||
        value.accents.some(step => typeof step !== "boolean") ||
        typeof value.accentVolume !== "number" || !Number.isFinite(value.accentVolume) ||
        value.accentVolume < 0 || value.accentVolume > 2))) {
    throw new Error("Invalid 16-step drum pattern.");
  }
  return { format: value.format, version: 2,
    drums: Object.fromEntries(tracks.map(name => [name, [...value.drums[name]]])),
    // Verzija 1 nema zasebne accent korake pa se migrira na zadanu accent glasnoću 1.5.
    accents: value.version === 1 ? emptyAccents() : [...value.accents],
    accentVolume: value.version === 1 ? 1.5 : value.accentVolume };
}
