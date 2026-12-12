function randomValue(min, max, step, logarithmic, random) {
  const position = Math.max(0, Math.min(1, random()));
  // Logaritamske kontrole ravnomjerno raspoređuju omjere, a zatim se sve vrijednosti kvantiziraju na korak.
  const raw = logarithmic ? min * (max / min) ** position : min + (max - min) * position;
  const precision = `${step}`.split(".")[1]?.length || 0;
  return Number((min + Math.round((raw - min) / step) * step).toFixed(precision));
}

function randomizeFields(target, fields, random, locked, prefix, names = {}) {
  for (const [key, min, max, step = 0.01, logarithmic = false] of fields) {
    if (locked.has(`${prefix}.${names[key] || key}`)) continue;
    target[key] = randomValue(min, max, step, logarithmic, random);
  }
}

export function randomizeKnobs(settings, random = Math.random) {
  const next = structuredClone(settings);
  const locked = new Set(settings.mode === "modular" ? settings.patchbay.cables.map(cable => cable.to) : []);
  randomizeFields(next, [
    ["attack", 0.01, 3, 0.01, true], ["decay", 0.01, 3, 0.01, true],
    ["sustain", 0, 1], ["release", 0.01, 3, 0.01, true],
  ], random, locked, "env");
  randomizeFields(next.synth, [
    ["pulseWidth", 0.05, 0.95], ["portamento", 0, 0.5],
  ], random, locked, "vco");
  randomizeFields(next.synth, [["subLevel", 0, 1]], random, locked, "sub", { subLevel: "level" });
  randomizeFields(next.synth, [["noiseLevel", 0, 1]], random, locked, "noise", { noiseLevel: "level" });
  randomizeFields(next.synth.vco, [
    ["octave", -3, 3, 1], ["semitone", -12, 12, 1], ["fine", -100, 100, 1], ["level", 0, 1],
  ], random, locked, "vco");
  randomizeFields(next.synth.vca, [["level", 0, 1]], random, locked, "vca");
  randomizeFields(next.synth.lfo, [["rate", 0.05, 20, 0.05, true], ["depth", 0, 1]], random, locked, "lfo");
  randomizeFields(next.synth.filterEnvelope, [
    ["amount", 0, 1], ["attack", 0.01, 3, 0.01, true], ["decay", 0.01, 3, 0.01, true],
    ["sustain", 0, 1], ["release", 0.01, 3, 0.01, true],
  ], random, locked, "vcfEnvelope");
  randomizeFields(next.filter, [["cutoff", 40, 18000, 10, true], ["q", 0.1, 20, 0.1, true]],
    random, locked, "vcf", { q: "resonance" });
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
    randomizeFields(next.modules[id], fields, random, locked, id, { q: "resonance" });
  }
  next.modules.vcaMixer.levels = next.modules.vcaMixer.levels.map((value, index) =>
    locked.has(`vcaMixer.ch${index + 1}.level`) ? value : randomValue(0, 1, 0.01, false, random));
  randomizeFields(next.eq, [
    ["lowFrequency", 40, 950, 10, true], ["highFrequency", 1000, 12000, 50, true],
  ], random, locked, "eq");
  randomizeFields(next.fx.distortion, [["amount", 0, 1], ["mix", 0, 1]], random, locked, "distortion", { amount: "drive" });
  randomizeFields(next.fx.chorus, [
    ["rate", 0.1, 8, 0.1, true], ["depth", 0, 1], ["mix", 0, 1],
  ], random, locked, "chorus");
  randomizeFields(next.fx.phaser, [["rate", 0.1, 8, 0.1, true], ["mix", 0, 1]], random, locked, "phaser");
  randomizeFields(next.fx.delay, [
    ["time", 0.05, 1.5, 0.01, true], ["feedback", 0, 0.85], ["mix", 0, 1],
  ], random, locked, "delay");
  randomizeFields(next.fx.reverb, [["room", 0, 0.95], ["mix", 0, 1]], random, locked, "reverb");
  randomizeFields(next.fx.gate, [["depth", 0, 1]], random, locked, "gate");
  randomizeFields(next.acid, [
    ["amount", 0, 1], ["decay", 0.03, 2, 0.01, true], ["accent", 0, 1], ["slide", 0, 0.3],
  ], random, locked, "acid");
  return next;
}
