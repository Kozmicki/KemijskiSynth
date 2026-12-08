const tracks = ["kick", "snare", "closedHat", "openHat"];
const pattern = steps => Object.fromEntries(tracks.map(name =>
  [name, Array.from({ length: 16 }, (_, index) => (steps[name] || []).includes(index + 1))]));

export const drumPatterns = [
  { id: "empty", name: "Empty", drums: pattern({}) },
  { id: "four-floor", name: "Four on the floor", drums: pattern({
    kick: [1, 5, 9, 13], snare: [5, 13], closedHat: [3, 7, 11, 15], openHat: [15],
  }) },
  { id: "breakbeat", name: "Breakbeat", drums: pattern({
    kick: [1, 7, 11], snare: [5, 13], closedHat: [1, 3, 5, 7, 9, 11, 13, 15], openHat: [12],
  }) },
];

export function validateDrumPattern(value) {
  if (!value || value.format !== "chem-music-studio-drums" || value.version !== 1 ||
      !value.drums || typeof value.drums !== "object" || Array.isArray(value.drums) ||
      Object.keys(value.drums).length !== tracks.length ||
      tracks.some(name => !Array.isArray(value.drums[name]) || value.drums[name].length !== 16 ||
        value.drums[name].some(step => typeof step !== "boolean"))) {
    throw new Error("Invalid 16-step drum pattern.");
  }
  return { format: value.format, version: 1,
    drums: Object.fromEntries(tracks.map(name => [name, [...value.drums[name]]])) };
}
