function randomValue(min, max, step, logarithmic, random) {
  const position = Math.max(0, Math.min(1, random()));
  const raw = logarithmic ? min * (max / min) ** position : min + (max - min) * position;
  const precision = `${step}`.split(".")[1]?.length || 0;
  return Number((min + Math.round((raw - min) / step) * step).toFixed(precision));
}

function randomizeFields(target, fields, random) {
  for (const [key, min, max, step = 0.01, logarithmic = false] of fields) {
    target[key] = randomValue(min, max, step, logarithmic, random);
  }
}

export function randomizeKnobs(settings, random = Math.random) {
  const next = structuredClone(settings);
  randomizeFields(next, [
    ["bpm", 60, 180, 1],
    ["attack", 0.01, 3, 0.01, true], ["decay", 0.01, 3, 0.01, true],
    ["sustain", 0, 1], ["release", 0.01, 3, 0.01, true],
  ], random);
  randomizeFields(next.synth, [
    ["pulseWidth", 0.05, 0.95], ["subLevel", 0, 1], ["noiseLevel", 0, 1],
    ["portamento", 0, 0.5],
  ], random);
  randomizeFields(next.synth.vco, [
    ["octave", -3, 3, 1], ["semitone", -12, 12, 1], ["fine", -100, 100, 1], ["level", 0, 1],
  ], random);
  randomizeFields(next.synth.vca, [["level", 0, 1]], random);
  randomizeFields(next.synth.lfo, [["rate", 0.05, 20, 0.05, true], ["depth", 0, 1]], random);
  randomizeFields(next.synth.filterEnvelope, [
    ["amount", 0, 1], ["attack", 0.01, 3, 0.01, true], ["decay", 0.01, 3, 0.01, true],
    ["sustain", 0, 1], ["release", 0.01, 3, 0.01, true],
  ], random);
  randomizeFields(next.filter, [["cutoff", 40, 18000, 10, true], ["q", 0.1, 20, 0.1, true]], random);
  const moduleFields = {
    vco2: [["octave", -3, 3, 1], ["semitone", -12, 12, 1], ["fine", -100, 100, 1],
      ["level", 0, 1], ["pulseWidth", 0.05, 0.95]],
    lfo2: [["rate", 0.05, 20, 0.05, true], ["depth", 0, 1]],
    lfo3: [["rate", 0.05, 20, 0.05, true], ["depth", 0, 1]],
    vcf2: [["cutoff", 40, 18000, 10, true], ["q", 0.1, 20, 0.1, true]],
    vcf3: [["cutoff", 40, 18000, 10, true], ["q", 0.1, 20, 0.1, true]],
    vca2: [["level", 0, 1]],
    vca3: [["level", 0, 1]],
  };
  for (const [id, fields] of Object.entries(moduleFields)) {
    randomizeFields(next.modules[id], fields, random);
  }
  next.modules.vcaMixer.levels = next.modules.vcaMixer.levels.map(() => randomValue(0, 1, 0.01, false, random));
  randomizeFields(next.eq, [
    ["low", -18, 18, 0.5], ["mid", -18, 18, 0.5], ["high", -18, 18, 0.5],
    ["lowFrequency", 40, 950, 10, true], ["highFrequency", 1000, 12000, 50, true],
  ], random);
  randomizeFields(next.fx.distortion, [["amount", 0, 1], ["mix", 0, 1]], random);
  randomizeFields(next.fx.chorus, [
    ["rate", 0.1, 8, 0.1, true], ["depth", 0, 1], ["mix", 0, 1],
  ], random);
  randomizeFields(next.fx.phaser, [["rate", 0.1, 8, 0.1, true], ["mix", 0, 1]], random);
  randomizeFields(next.fx.delay, [
    ["time", 0.05, 1.5, 0.01, true], ["feedback", 0, 0.85], ["mix", 0, 1],
  ], random);
  randomizeFields(next.fx.reverb, [["room", 0, 0.95], ["mix", 0, 1]], random);
  randomizeFields(next.fx.gate, [["depth", 0, 1]], random);
  randomizeFields(next.acid, [
    ["amount", 0, 1], ["decay", 0.03, 2, 0.01, true], ["accent", 0, 1], ["slide", 0, 0.3],
  ], random);
  for (const layer of Object.values(next.layers)) {
    randomizeFields(layer, [["volume", 0, 1], ["pan", -1, 1]], random);
  }
  for (const channel of next.mixer.channels) {
    randomizeFields(channel, [["gain", 0, 2], ["pan", -1, 1]], random);
  }
  randomizeFields(next.mixer, [["gain", 0, 2], ["pan", -1, 1], ["level", 0, 1]], random);
  for (const name of Object.keys(next.drumLevels)) {
    next.drumLevels[name] = randomValue(0, 1, 0.01, false, random);
  }
  return next;
}
