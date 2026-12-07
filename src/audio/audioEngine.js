import * as Tone from "tone";
import { atomVoices } from "./atomSounds.js";
import { irVoices } from "./irSounds.js";
import { backgroundVoices } from "./backgroundSound.js";
import { melodyDuration, melodySequence, sequencerNote, sequencerSequence } from "./melody.js";
import { hasModularAudioPath, hasPatchCable, initialPatchCables } from "./patchbay.js";

const initialSequencerSteps = [0, 0, 7, 0, 3, 0, 7, 10, 0, 0, 7, 0, 3, 0, 7, 5];

export const initialAudioSettings = {
  master: 1, muted: false, waveform: "sine",
  attack: 0.05, decay: 0.2, sustain: 0.8, release: 0.3,
  duration: 8, bpm: 112, mode: "spectrum",
  patchbay: { source: "vco", cables: initialPatchCables },
  acid: { enabled: false, amount: 0.65, decay: 0.2, accent: 0.35, slide: 0.04 },
  synth: {
    pulseWidth: 0.5, subLevel: 0, noiseLevel: 0, noiseType: "white", portamento: 0,
    vco: { level: 1, octave: 0, semitone: 0, fine: 0 },
    vca: { level: 1 },
    lfo: { enabled: false, waveform: "sine", rate: 0.5, depth: 0, target: "filter" },
    filterEnvelope: { enabled: false, amount: 0.45, attack: 0.01, decay: 0.25, sustain: 0, release: 0.12 },
  },
  modules: {
    vco2: { waveform: "sawtooth", level: 0.5, octave: 0, semitone: 0, fine: 0, pulseWidth: 0.5 },
    lfo2: { enabled: false, waveform: "sine", rate: 0.5, depth: 0 },
    lfo3: { enabled: false, waveform: "sine", rate: 0.5, depth: 0 },
    vcf2: { enabled: true, type: "lowpass", cutoff: 8000, q: 1, slope: -24 },
    vcf3: { enabled: true, type: "lowpass", cutoff: 8000, q: 1, slope: -24 },
  },
  eq: { low: 0, mid: 0, high: 0, lowFrequency: 250, highFrequency: 2500 },
  sequencer: {
    length: 16,
    steps: Array.from({ length: 32 }, (_, index) => ({
      enabled: index < 16,
      note: initialSequencerSteps[index % initialSequencerSteps.length],
      accent: index % 4 === 0,
      slide: index % 8 === 7,
    })),
  },
  drums: Object.fromEntries(["kick", "snare", "closedHat", "openHat"].map(name =>
    [name, Array(16).fill(false)])),
  layers: {
    atoms: { enabled: true, solo: false, volume: 0.7, pan: 0 },
    peaks: { enabled: true, solo: false, volume: 0.7, pan: 0 },
    background: { enabled: true, solo: false, volume: 0.4, pan: 0 },
  },
  filter: { enabled: false, type: "lowpass", cutoff: 8000, q: 1, slope: -24 },
  fx: {
    distortion: { enabled: false, amount: 0.4, mix: 0.3 },
    chorus: { enabled: false, rate: 1.5, depth: 0.5, mix: 0.25 },
    phaser: { enabled: false, rate: 0.5, mix: 0.3 },
    delay: { enabled: false, time: 0.3, feedback: 0.3, mix: 0.25, sync: false },
    reverb: { enabled: false, room: 0.6, mix: 0.2 },
    gate: { enabled: false, division: 2, depth: 0.8 },
  },
};

export function voicePlan(counts, spectrum) {
  return {
    atoms: atomVoices(counts),
    peaks: irVoices(spectrum?.peaks || []),
    background: backgroundVoices(spectrum?.background || []),
  };
}

function validatePlan(plan, settings, sampleRate) {
  for (const [layer, voices] of Object.entries(plan)) {
    if (voices.length > (layer === "atoms" ? 128 : layer === "peaks" ? 16 : 36)) {
      throw new Error("Too many audio voices.");
    }
    if (settings.layers[layer].enabled && voices.some(voice =>
      !Number.isFinite(voice.frequency) || voice.frequency <= 0 ||
      voice.frequency >= sampleRate / 2 || !Number.isFinite(voice.strength) ||
      voice.strength < 0 || voice.strength > 1)) {
      throw new Error(
        `Layer ${layer} contains a frequency outside the audio device range ` +
        `(Nyquist: ${(sampleRate / 2).toFixed(0)} Hz). Disable the layer or change the composition.`
      );
    }
  }
}

function layerGain(settings, name) {
  const layer = settings.layers[name];
  const anySolo = Object.values(settings.layers).some(item => item.solo && item.enabled);
  return layer.enabled && (!anySolo || layer.solo) ? layer.volume : 0;
}

function hasVcoSource(settings) {
  return settings.patchbay.source !== "molecule";
}

function hasMoleculeSource(settings) {
  return settings.patchbay.source !== "vco";
}

function vcoPitchRatio(settings) {
  const { octave, semitone, fine } = settings.synth.vco;
  return 2 ** (octave + semitone / 12 + fine / 1200);
}

function vcoSourceAudible(settings) {
  const cables = settings.patchbay.cables;
  return (settings.synth.vco.level > 0 && hasPatchCable(cables, "vco.out", "mixer.in")) ||
    (settings.modules.vco2.level > 0 && hasPatchCable(cables, "vco2.out", "mixer.in")) ||
    (settings.synth.subLevel > 0 && hasPatchCable(cables, "sub.out", "mixer.in")) ||
    (settings.synth.noiseLevel > 0 && hasPatchCable(cables, "noise.out", "mixer.in"));
}

function moleculeSourceAudible(plan, settings) {
  const cables = settings.patchbay.cables;
  const aggregate = hasPatchCable(cables, "molecule.out", "mixer.in");
  return ["atoms", "peaks", "background"].some(layer => {
    const port = `molecule.${layer === "atoms" ? "atoms" : layer}.out`;
    const connected = aggregate || hasPatchCable(cables, port, "mixer.in");
    return connected && plan[layer].length > 0 && layerGain(settings, layer) > 0;
  });
}

function activeDrumGate(settings) {
  return Object.entries(settings.drums).some(([name, steps]) =>
    steps.some(Boolean) && hasPatchCable(settings.patchbay.cables, `drums.${name}.gate`, "env.gate"));
}

function activeDrumAudio(settings) {
  return hasPatchCable(settings.patchbay.cables, "drums.out", "output.in") &&
    Object.values(settings.drums).some(steps => steps.some(Boolean));
}

function activeDrums(settings) {
  return activeDrumAudio(settings) ||
    (activeDrumGate(settings) && hasModularAudioPath(settings.patchbay.cables, settings.patchbay.source));
}

function modularPatchError(settings) {
  if (activeDrumAudio(settings)) return "";
  if (!hasModularAudioPath(settings.patchbay.cables, settings.patchbay.source) ||
      (!hasPatchCable(settings.patchbay.cables, "seq.gate", "env.gate") && !activeDrumGate(settings)) ||
      (hasVcoSource(settings) &&
        !hasPatchCable(settings.patchbay.cables, "seq.pitch", "vco.pitch") &&
        !hasPatchCable(settings.patchbay.cables, "seq.pitch", "vco2.pitch"))) {
    const pitch = hasVcoSource(settings) ? " and SEQ PITCH → VCO or VCO 2" : "";
    return `Connect an audio path to OUTPUT, SEQ GATE → ADSR${pitch}.`;
  }
  return "";
}

function createGraph(plan, settings, startTime, stopTime = null, sequence = null, onNote = null) {
  const nodes = [];
  const keep = node => { nodes.push(node); return node; };
  const master = keep(new Tone.Gain(settings.muted ? 0 : settings.master * 0.65)).toDestination();
  const analyser = keep(new Tone.Analyser("fft", 64));
  master.connect(analyser);
  const input = keep(new Tone.Gain());
  const filter = keep(new Tone.Filter({ type: settings.filter.type, frequency: settings.filter.cutoff,
    Q: settings.filter.q, rolloff: settings.filter.slope }));
  const filterEnvelope = keep(new Tone.Envelope({
    attack: 0.005, decay: settings.acid.decay, sustain: 0, release: 0.005,
  }));
  const filterEnvelopeGain = keep(new Tone.Gain(settings.acid.amount * (18000 - settings.filter.cutoff)));
  filterEnvelope.chain(filterEnvelopeGain, filter.frequency);
  const vcfEnvelope = keep(new Tone.Envelope({
    attack: settings.synth.filterEnvelope.attack, decay: settings.synth.filterEnvelope.decay,
    sustain: settings.synth.filterEnvelope.sustain, release: settings.synth.filterEnvelope.release,
  }));
  const vcfEnvelopeGain = keep(new Tone.Gain(settings.synth.filterEnvelope.enabled
    ? settings.synth.filterEnvelope.amount * (18000 - settings.filter.cutoff) : 0));
  vcfEnvelope.chain(vcfEnvelopeGain, filter.frequency);
  const dry = keep(new Tone.Gain(settings.filter.enabled ? 0 : 1));
  const filtered = keep(new Tone.Gain(settings.filter.enabled ? 1 : 0));
  const eq = keep(new Tone.EQ3({ low: settings.eq.low, mid: settings.eq.mid, high: settings.eq.high,
    lowFrequency: settings.eq.lowFrequency, highFrequency: settings.eq.highFrequency }));
  const distortion = keep(new Tone.Distortion({ distortion: settings.fx.distortion.amount, wet: 0 }));
  const chorus = keep(new Tone.Chorus({ frequency: settings.fx.chorus.rate, depth: settings.fx.chorus.depth, wet: 0 })).start(startTime);
  const phaser = keep(new Tone.Phaser({ frequency: settings.fx.phaser.rate, stages: 4, wet: 0 }));
  const delay = keep(new Tone.FeedbackDelay({ delayTime: settings.fx.delay.time, maxDelay: 2, wet: 0 }));
  const reverb = keep(new Tone.Freeverb({ roomSize: settings.fx.reverb.room, wet: 0 }));
  const gate = keep(new Tone.Tremolo({ frequency: settings.bpm / 60 * settings.fx.gate.division,
    type: "square", depth: settings.fx.gate.depth, spread: 0, wet: 0 })).start(startTime);
  input.connect(dry);
  input.connect(filter);
  filter.connect(filtered);
  dry.connect(eq);
  filtered.connect(eq);
  eq.connect(distortion);
  distortion.chain(chorus, phaser, delay, reverb, gate, master);
  const layers = {};
  const mainOscillators = [];
  const subOscillators = [];
  const subGains = [];
  const layerNoises = [];
  for (const name of ["atoms", "peaks", "background"]) {
    const voices = (sequence?.layer === name ? [] : plan[name])
      .filter(voice => voice.frequency < Tone.getContext().sampleRate / 2);
    const envelope = keep(new Tone.AmplitudeEnvelope({
      attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
    }));
    const pan = keep(new Tone.Panner(settings.layers[name].pan));
    const gain = keep(new Tone.Gain(layerGain(settings, name)));
    envelope.chain(pan, gain, input);
    const total = voices.reduce((sum, voice) => sum + voice.strength, 0) || 1;
    for (const voice of voices) {
      const oscillator = keep(new Tone.OmniOscillator({ frequency: voice.frequency, type: settings.waveform }));
      if (settings.waveform === "pulse") oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
      const baseGain = 0.5 * voice.strength / total;
      const voiceGain = keep(new Tone.Gain(baseGain));
      oscillator.connect(voiceGain);
      voiceGain.connect(envelope);
      oscillator.start(startTime);
      if (stopTime !== null) oscillator.stop(stopTime);
      mainOscillators.push(oscillator);
      const sub = keep(new Tone.OmniOscillator({ frequency: voice.frequency / 2, type: "square" }));
      const subGain = keep(new Tone.Gain(baseGain * settings.synth.subLevel));
      sub.connect(subGain);
      subGain.connect(envelope);
      sub.start(startTime);
      if (stopTime !== null) sub.stop(stopTime);
      subOscillators.push(sub);
      subGains.push({ gain: subGain, base: baseGain });
    }
    let noise = null;
    let noiseGain = null;
    if (sequence?.layer !== name) {
      noise = keep(new Tone.Noise(settings.synth.noiseType));
      noiseGain = keep(new Tone.Gain(settings.synth.noiseLevel * 0.1));
      noise.connect(noiseGain);
      noiseGain.connect(envelope);
      noise.start(startTime);
      if (stopTime !== null) noise.stop(stopTime);
      layerNoises.push({ noise, gain: noiseGain });
    }
    envelope.triggerAttack(startTime);
    if (stopTime !== null) {
      const release = Math.min(settings.release, Math.max(0.01, stopTime * 0.4));
      envelope.release = release;
      envelope.triggerRelease(stopTime - release);
    }
    layers[name] = { envelope, pan, gain, noise, noiseGain };
  }
  const lfoRange = settings.synth.lfo.target === "filter" ? 5000 : 1200;
  const lfo = keep(new Tone.LFO({ frequency: settings.synth.lfo.rate, type: settings.synth.lfo.waveform,
    min: -lfoRange, max: lfoRange, amplitude: 0 }).start(startTime));
  if (settings.synth.lfo.enabled) {
    if (settings.synth.lfo.target === "filter") lfo.connect(filter.frequency);
    else {
      for (const oscillator of [...mainOscillators, ...subOscillators]) lfo.connect(oscillator.detune);
    }
  }
  const graph = { nodes, master, analyser, input, filter, filterEnvelope, filterEnvelopeGain, vcfEnvelope, vcfEnvelopeGain,
    dry, filtered, eq, distortion, chorus, phaser,
    delay, reverb, gate, layers, mainOscillators, subOscillators, subGains, layerNoises,
    lfo, plan, sequence, settings };
  if (!sequence && settings.filter.enabled && settings.synth.filterEnvelope.enabled) {
    vcfEnvelope.triggerAttack(startTime);
    if (stopTime !== null) {
      const release = Math.min(settings.synth.filterEnvelope.release, Math.max(0.01, stopTime * 0.4));
      vcfEnvelope.triggerRelease(stopTime - release);
    }
  }
  if (sequence?.notes.some(note => note.enabled !== false)) {
    const vcoSequence = sequence.kind === "sequencer";
    const pitchRatio = vcoSequence ? vcoPitchRatio(settings) : 1;
    const melodyEnvelope = keep(new Tone.AmplitudeEnvelope({
      attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
    }));
    const oscillator = keep(new Tone.OmniOscillator({
      frequency: sequence.notes[0].frequency * pitchRatio, type: settings.waveform,
    }));
    if (settings.waveform === "pulse") oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
    if (settings.synth.lfo.enabled && settings.synth.lfo.target === "pitch") lfo.connect(oscillator.detune);
    const gain = keep(new Tone.Gain(0.5 * (vcoSequence ? settings.synth.vco.level : 1)));
    const melodyVcaGain = keep(new Tone.Gain(vcoSequence ? settings.synth.vca.level : 1));
    oscillator.chain(gain, melodyEnvelope, melodyVcaGain, layers[sequence.layer].envelope);
    oscillator.start(startTime);
    if (stopTime !== null) oscillator.stop(stopTime);
    mainOscillators.push(oscillator);
    const subOscillator = keep(new Tone.OmniOscillator({
      frequency: sequence.notes[0].frequency * pitchRatio / 2, type: "square",
    }));
    if (settings.synth.lfo.enabled && settings.synth.lfo.target === "pitch") lfo.connect(subOscillator.detune);
    const subGain = keep(new Tone.Gain(settings.synth.subLevel * 0.5));
    subOscillator.connect(subGain);
    subGain.connect(melodyEnvelope);
    subOscillator.start(startTime);
    if (stopTime !== null) subOscillator.stop(stopTime);
    subOscillators.push(subOscillator);
    subGains.push({ gain: subGain, base: 0.5 });
    const melodyNoise = keep(new Tone.Noise(settings.synth.noiseType));
    const melodyNoiseGain = keep(new Tone.Gain(settings.synth.noiseLevel * 0.1));
    melodyNoise.connect(melodyNoiseGain);
    melodyNoiseGain.connect(melodyEnvelope);
    melodyNoise.start(startTime);
    if (stopTime !== null) melodyNoise.stop(stopTime);
    graph.melodyNoise = melodyNoise;
    graph.melodyNoiseGain = melodyNoiseGain;
    graph.sequenceOscillator = oscillator;
    graph.sequenceSubOscillator = subOscillator;
    graph.vcoSequenceGain = gain;
    graph.melodyVcaGain = melodyVcaGain;
    graph.vcoSequence = vcoSequence;
    graph.currentNoteFrequency = sequence.notes[0].frequency;
    const transport = Tone.getTransport();
    transport.bpm.value = Math.max(1, settings.bpm);
    let index = 0;
    const loop = keep(new Tone.Loop(time => {
      const current = graph.settings;
      if (current.bpm === 0) return;
      const sequenceIndex = index % sequence.notes.length;
      const step = sequence.kind === "sequencer" ? current.sequencer.steps[sequenceIndex] : null;
      const note = step ? sequencerNote(step, sequenceIndex) : sequence.notes[sequenceIndex];
      if (!note || note.enabled === false) {
        index++;
        return;
      }
      const accented = note.accent ?? index % 4 === 0;
      const accentAmount = current.acid.enabled ? current.acid.accent : note.kind === "step" ? 0.35 : 0;
      const velocity = Math.min(1, 0.65 * Math.max(0.12, note.strength) *
        (accented ? 1 + accentAmount : 1));
      const interval = 30 / current.bpm;
      const pitchRatio = graph.vcoSequence ? vcoPitchRatio(current) : 1;
      const frequency = note.frequency * pitchRatio;
      graph.currentNoteFrequency = note.frequency;
      const previousFrequency = oscillator.frequency.getValueAtTime(time);
      oscillator.frequency.cancelScheduledValues(time);
      const slide = note.kind === "step" ? note.slide : current.acid.enabled && current.acid.slide > 0;
      const glideTime = note.kind === "step" && note.slide ? interval * 0.5 :
        Math.max(current.acid.enabled && note.kind !== "step" ? current.acid.slide : 0,
          current.synth.portamento);
      if ((slide || glideTime > 0) && index > 0) {
        oscillator.frequency.setValueAtTime(previousFrequency, time);
        oscillator.frequency.linearRampToValueAtTime(frequency, time + Math.min(glideTime, interval * 0.8));
      } else {
        oscillator.frequency.setValueAtTime(frequency, time);
      }
      subOscillator.frequency.setValueAtTime(frequency / 2, time);
      melodyEnvelope.triggerAttackRelease(interval * 0.8, time, velocity);
      if (current.filter.enabled && current.synth.filterEnvelope.enabled) {
        vcfEnvelope.triggerAttackRelease(interval * 0.8, time, velocity);
      }
      if (current.acid.enabled && current.filter.enabled) {
        filterEnvelope.triggerAttack(time, accented ? 1 : 0.65);
      }
      const indexForDraw = note.kind === "step" ? note.step : sequenceIndex;
      if (onNote && !current.muted && layerGain(current, sequence.layer) > 0) {
        Tone.getDraw().schedule(() => {
          if (graph.settings.bpm > 0 && !graph.settings.muted && layerGain(graph.settings, sequence.layer) > 0) {
            onNote({ ...note, index: indexForDraw });
          }
        }, time);
      }
      index++;
    }, "8n"));
    loop.start(0);
    transport.start(startTime);
    graph.transport = transport;
    graph.melodyEnvelope = melodyEnvelope;
  }
  applySettings(graph, settings);
  return graph;
}

function createModularGraph(plan, settings, startTime, stopTime, sequence, onNote = null) {
  const nodes = [];
  const keep = node => { nodes.push(node); return node; };
  const cables = settings.patchbay.cables;
  const master = keep(new Tone.Gain(settings.muted ? 0 : settings.master * 0.65)).toDestination();
  const analyser = keep(new Tone.Analyser("fft", 64));
  master.connect(analyser);
  const mixer = keep(new Tone.Gain());
  const envelope = keep(new Tone.AmplitudeEnvelope({
    attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
  }));
  const filter = keep(new Tone.Filter({ type: settings.filter.type, frequency: settings.filter.cutoff,
    Q: settings.filter.q, rolloff: settings.filter.slope }));
  const filterInput = keep(new Tone.Gain());
  const dry = keep(new Tone.Gain(settings.filter.enabled ? 0 : 1));
  const filtered = keep(new Tone.Gain(settings.filter.enabled ? 1 : 0));
  const filterOutput = keep(new Tone.Gain());
  filterInput.connect(dry);
  filterInput.connect(filter);
  filter.connect(filtered);
  dry.connect(filterOutput);
  filtered.connect(filterOutput);
  const extraFilters = Object.fromEntries(["vcf2", "vcf3"].map(id => {
    const config = settings.modules[id];
    const input = keep(new Tone.Gain());
    const output = keep(new Tone.Gain());
    const node = keep(new Tone.Filter({ type: config.type, frequency: config.cutoff, Q: config.q, rolloff: config.slope }));
    const bypass = keep(new Tone.Gain(config.enabled ? 0 : 1));
    const wet = keep(new Tone.Gain(config.enabled ? 1 : 0));
    input.chain(bypass, output);
    input.chain(node, wet, output);
    return [id, { input, output, node, bypass, wet }];
  }));
  const envelopeControlsVca = hasPatchCable(cables, "env.cv", "vca.level");
  const vca = keep(new Tone.Gain(envelopeControlsVca ? 0 : 1));
  const vcaOutput = keep(new Tone.Gain(settings.synth.vca.level));
  vca.connect(vcaOutput);
  const outputLevel = keep(new Tone.Gain(1));
  const drumBus = keep(new Tone.Gain(0.15));
  const drums = {
    kick: keep(new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 5,
      envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.1 } })),
    snare: keep(new Tone.NoiseSynth({ noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.05 } })),
    closedHat: keep(new Tone.NoiseSynth({ noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.01 } })),
    openHat: keep(new Tone.NoiseSynth({ noise: { type: "white" },
      envelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.05 } })),
  };
  for (const drum of Object.values(drums)) drum.connect(drumBus);
  const eq = keep(new Tone.EQ3({ low: settings.eq.low, mid: settings.eq.mid, high: settings.eq.high,
    lowFrequency: settings.eq.lowFrequency, highFrequency: settings.eq.highFrequency }));
  const distortion = keep(new Tone.Distortion({ distortion: settings.fx.distortion.amount, wet: 0 }));
  const chorus = keep(new Tone.Chorus({ frequency: settings.fx.chorus.rate, depth: settings.fx.chorus.depth, wet: 0 })).start(startTime);
  const phaser = keep(new Tone.Phaser({ frequency: settings.fx.phaser.rate, stages: 4, wet: 0 }));
  const delay = keep(new Tone.FeedbackDelay({ delayTime: settings.fx.delay.time, maxDelay: 2, wet: 0 }));
  const reverb = keep(new Tone.Freeverb({ roomSize: settings.fx.reverb.room, wet: 0 }));
  const gate = keep(new Tone.Tremolo({ frequency: settings.bpm / 60 * settings.fx.gate.division,
    type: "square", depth: settings.fx.gate.depth, spread: 0, wet: 0 })).start(startTime);
  eq.chain(distortion, chorus, phaser, delay, reverb, gate, master);
  const oscillator = keep(new Tone.OmniOscillator({ frequency: sequence.notes[0].frequency, type: settings.waveform }));
  if (settings.waveform === "pulse") oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
  const vcoGain = settings.patchbay.source === "both" ? 0.35 : 0.5;
  const oscillatorGain = keep(new Tone.Gain(hasVcoSource(settings) ? vcoGain * settings.synth.vco.level : 0));
  oscillator.connect(oscillatorGain);
  const secondVco = keep(new Tone.OmniOscillator({
    frequency: sequence.notes[0].frequency, type: settings.modules.vco2.waveform,
  }));
  if (settings.modules.vco2.waveform === "pulse") secondVco.width.value = settings.modules.vco2.pulseWidth * 2 - 1;
  const secondVcoGain = keep(new Tone.Gain(hasVcoSource(settings) ? vcoGain * settings.modules.vco2.level : 0));
  secondVco.connect(secondVcoGain);
  const subOscillator = keep(new Tone.OmniOscillator({
    frequency: sequence.notes[0].frequency / 2, type: "square",
  }));
  const subGain = keep(new Tone.Gain(hasVcoSource(settings) ? settings.synth.subLevel * vcoGain : 0));
  subOscillator.connect(subGain);
  const noise = keep(new Tone.Noise(settings.synth.noiseType));
  const noiseGain = keep(new Tone.Gain(settings.synth.noiseLevel * 0.1));
  noise.connect(noiseGain);
  const moleculeBus = keep(new Tone.Gain());
  const moleculeLayerBuses = {};
  const moleculeSources = [];
  const moleculePanners = [];
  if (hasMoleculeSource(settings)) {
    for (const layer of ["atoms", "peaks", "background"]) {
      const voices = plan[layer].filter(voice => voice.frequency < Tone.getContext().sampleRate / 2);
      const total = voices.reduce((sum, voice) => sum + voice.strength, 0) || 1;
      const layerBus = keep(new Tone.Gain());
      const panner = keep(new Tone.Panner(settings.layers[layer].pan));
      layerBus.chain(panner, moleculeBus);
      moleculeLayerBuses[layer] = panner;
      moleculePanners.push({ panner, layer });
      for (const voice of voices) {
        const moleculeOscillator = keep(new Tone.OmniOscillator({
          frequency: voice.frequency, type: settings.waveform,
        }));
        if (settings.waveform === "pulse") moleculeOscillator.width.value = settings.synth.pulseWidth * 2 - 1;
        const gain = keep(new Tone.Gain(0.5 * voice.strength / total));
        moleculeOscillator.connect(gain);
        gain.connect(layerBus);
        moleculeOscillator.start(startTime);
        if (stopTime !== null) moleculeOscillator.stop(stopTime);
        moleculeSources.push({ oscillator: moleculeOscillator, gain, base: 0.5 * voice.strength / total, layer });
      }
    }
  }
  const lfo = keep(new Tone.LFO({ frequency: settings.synth.lfo.rate, type: settings.synth.lfo.waveform,
    min: -1, max: 1, amplitude: settings.synth.lfo.enabled ? 1 : 0 }).start(startTime));
  const extraLfos = Object.fromEntries(["lfo2", "lfo3"].map(id => [id, keep(new Tone.LFO({
    frequency: settings.modules[id].rate, type: settings.modules[id].waveform, min: -1, max: 1,
    amplitude: settings.modules[id].enabled ? 1 : 0,
  }).start(startTime))]));
  const lfoFilterGain = keep(new Tone.Gain(Math.min(settings.synth.lfo.depth * 5000,
    settings.filter.cutoff - 40, 18000 - settings.filter.cutoff)));
  const lfoPitchGain = keep(new Tone.Gain(settings.synth.lfo.depth * 1200));
  const lfoVcaGain = keep(new Tone.Gain(settings.synth.lfo.depth * 0.35));
  if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vcf.cutoff")) {
    lfo.connect(lfoFilterGain);
    lfoFilterGain.connect(filter.frequency);
  }
  if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vco.pitch")) {
    lfo.connect(lfoPitchGain);
    lfoPitchGain.connect(oscillator.detune);
    lfoPitchGain.connect(subOscillator.detune);
  }
  if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vca.level")) {
    lfo.connect(lfoVcaGain);
    lfoVcaGain.connect(vca.gain);
  }
  const envelopeCv = keep(new Tone.Envelope({
    attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
  }));
  const cvSources = [["lfo.cv", lfo], ["lfo2.cv", extraLfos.lfo2], ["lfo3.cv", extraLfos.lfo3], ["env.cv", envelopeCv]];
  const filterEnvelopeGain = keep(new Tone.Gain(settings.acid.amount * (18000 - settings.filter.cutoff)));
  if (hasPatchCable(cables, "env.cv", "vcf.cutoff")) {
    envelopeCv.chain(filterEnvelopeGain, filter.frequency);
  }
  if (hasPatchCable(cables, "env.cv", "vca.level")) envelopeCv.connect(vca.gain);

  const effectCvGains = [];
  const connectEffectCv = (sourceId, source, targetId, target, amount) => {
    if (!hasPatchCable(cables, sourceId, targetId)) return;
    const gain = keep(new Tone.Gain());
    source.chain(gain, target);
    effectCvGains.push({ sourceId, targetId, gain, amount });
  };
  for (const band of ["low", "mid", "high"]) {
    const targetId = `eq.${band}`;
    for (const [sourceId, source] of cvSources) connectEffectCv(sourceId, source, targetId, eq[band], 0.45);
  }
  for (const [targetId, target] of [["vcf.resonance", filter.Q], ["output.level", master.gain]]) {
    for (const [sourceId, source] of cvSources) connectEffectCv(sourceId, source, targetId, target, 0.45);
  }
  for (const [sourceId, source] of cvSources.filter(([id]) => id === "lfo2.cv" || id === "lfo3.cv")) {
    connectEffectCv(sourceId, source, "vco.pitch", oscillator.detune, 1200);
    connectEffectCv(sourceId, source, "vco.pitch", subOscillator.detune, 1200);
    connectEffectCv(sourceId, source, "vcf.cutoff", filter.frequency, 2000);
    connectEffectCv(sourceId, source, "vca.level", vca.gain, 0.35);
  }
  for (const [sourceId, source] of cvSources.filter(([id]) => id !== "env.cv")) {
    connectEffectCv(sourceId, source, "vco2.pitch", secondVco.detune, 1200);
  }
  let modulatedDistortion = null;
  if (cables.some(cable => cable.to === "distortion.drive")) {
    const drive = keep(new Tone.Gain(1));
    modulatedDistortion = keep(new Tone.Distortion({ distortion: settings.fx.distortion.amount, wet: 1 }));
    distortion.effectSend.disconnect();
    distortion.effectSend.chain(drive, modulatedDistortion, distortion.effectReturn);
    for (const [sourceId, source] of cvSources) connectEffectCv(sourceId, source, "distortion.drive", drive.gain, 0.45);
  }

  const boundedCv = [];
  const cvTargets = [
    ...["vcf2", "vcf3"].flatMap(id => [
      [`${id}.cutoff`, extraFilters[id].node.frequency, 40, 18000, s => s.modules[id].cutoff],
      [`${id}.resonance`, extraFilters[id].node.Q, 0.1, 20, s => s.modules[id].q],
    ]),
    ["lfo.rate", lfo.frequency, 0.05, 20, s => s.synth.lfo.rate],
    ["eq.lowFrequency", eq.lowFrequency, 40, 950, s => s.eq.lowFrequency],
    ["eq.highFrequency", eq.highFrequency, 1000, 12000, s => s.eq.highFrequency],
    ["distortion.mix", distortion.wet, 0, 1, s => s.fx.distortion.mix, s => s.fx.distortion.enabled],
    ["chorus.rate", chorus.frequency, 0.1, 8, s => s.fx.chorus.rate],
    ["chorus.mix", chorus.wet, 0, 1, s => s.fx.chorus.mix, s => s.fx.chorus.enabled],
    ["phaser.rate", phaser.frequency, 0.1, 8, s => s.fx.phaser.rate],
    ["phaser.mix", phaser.wet, 0, 1, s => s.fx.phaser.mix, s => s.fx.phaser.enabled],
    ["delay.time", delay.delayTime, 0.05, 1.95,
      s => s.fx.delay.sync && s.bpm > 0 ? Math.min(1.95, 30 / s.bpm) : s.fx.delay.time],
    ["delay.feedback", delay.feedback, 0, 0.85, s => s.fx.delay.feedback],
    ["delay.mix", delay.wet, 0, 1, s => s.fx.delay.mix, s => s.fx.delay.enabled],
    ["reverb.room", reverb.roomSize, 0, 0.95, s => s.fx.reverb.room],
    ["reverb.mix", reverb.wet, 0, 1, s => s.fx.reverb.mix, s => s.fx.reverb.enabled],
    ["gate.depth", gate.depth, 0, 1, s => s.fx.gate.depth],
  ];
  for (const [id, target, min, max, value, enabled] of cvTargets) {
    const sources = cvSources
      .filter(([sourceId]) => hasPatchCable(cables, sourceId, id));
    if (!sources.length) continue;
    const base = keep(new Tone.Signal(0));
    const sum = keep(new Tone.Gain());
    // Keep summed CV inside the control's safe range, including feedback parameters.
    const shaper = keep(new Tone.WaveShaper(x =>
      min + (max - min) * Math.max(0, Math.min(1, (x + 0.25) * 2)), 4097));
    base.chain(sum, shaper, target);
    const gains = sources.map(([sourceId, source]) => {
      const gain = keep(new Tone.Gain());
      source.chain(gain, sum);
      return { sourceId, gain };
    });
    boundedCv.push({ target, min, max, value, enabled, base, gains });
  }

  const ports = {
    "vco.out": oscillatorGain, "vco2.out": secondVcoGain, "sub.out": subGain, "noise.out": noiseGain, "molecule.out": moleculeBus,
    "molecule.atoms.out": moleculeLayerBuses.atoms,
    "molecule.peaks.out": moleculeLayerBuses.peaks,
    "molecule.background.out": moleculeLayerBuses.background,
    "mixer.in": mixer, "mixer.out": mixer,
    "env.in": envelope, "env.out": envelope,
    "vcf.in": filterInput, "vcf.out": filterOutput,
    "vcf2.in": extraFilters.vcf2.input, "vcf2.out": extraFilters.vcf2.output,
    "vcf3.in": extraFilters.vcf3.input, "vcf3.out": extraFilters.vcf3.output,
    "vca.in": vca, "vca.out": vcaOutput, "output.in": outputLevel, "drums.out": drumBus,
  };
  for (const { from, to } of cables) {
    if (ports[from] && ports[to]) ports[from].connect(ports[to]);
  }
  outputLevel.connect(eq);
  oscillator.start(startTime);
  secondVco.start(startTime);
  subOscillator.start(startTime);
  noise.start(startTime);
  if (stopTime !== null) {
    oscillator.stop(stopTime);
    secondVco.stop(stopTime);
    subOscillator.stop(stopTime);
    noise.stop(stopTime);
  }
  const graph = {
    modular: true, nodes, master, analyser, mixer, envelope, filter, filterInput, filterOutput,
    dry, filtered, vca, vcaOutput, outputLevel, eq, distortion, chorus, phaser, delay, reverb, gate,
    oscillator, oscillatorGain, secondVco, secondVcoGain, extraFilters, extraLfos,
    subOscillator, subGain, noise, noiseGain, moleculeSources, moleculePanners,
    plan,
    lfo, lfoFilterGain, lfoPitchGain, lfoVcaGain, envelopeCv, filterEnvelopeGain, effectCvGains, boundedCv, modulatedDistortion,
    currentNoteFrequency: sequence.notes[0].frequency, settings, sequence, transport: null,
  };
  const transport = Tone.getTransport();
  transport.bpm.value = Math.max(1, settings.bpm);
  let index = 0;
  const loop = keep(new Tone.Loop(time => {
    const current = graph.settings;
    if (current.bpm === 0) return;
    const sequenceIndex = index % sequence.notes.length;
    const note = current.sequencer.steps[sequenceIndex].enabled
      ? sequencerNote(current.sequencer.steps[sequenceIndex], sequenceIndex)
      : { ...sequence.notes[sequenceIndex], enabled: false };
    if (!note || note.enabled === false) {
      index++;
      return;
    }
    const interval = 30 / current.bpm;
    const accented = note.accent ?? index % 4 === 0;
    const accentAmount = current.acid.enabled ? current.acid.accent : 0.35;
    const velocity = Math.min(1, 0.65 * Math.max(0.12, note.strength) *
      (accented ? 1 + accentAmount : 1));
    const pitchConnected = hasPatchCable(current.patchbay.cables, "seq.pitch", "vco.pitch");
    if (pitchConnected) {
      const frequency = note.frequency * vcoPitchRatio(current);
      graph.currentNoteFrequency = note.frequency;
      const previousFrequency = oscillator.frequency.getValueAtTime(time);
      oscillator.frequency.cancelScheduledValues(time);
      const glideTime = note.slide ? interval * 0.5 : current.synth.portamento;
      if ((note.slide || glideTime > 0) && index > 0) {
        const slideTime = Math.min(glideTime, interval * 0.8);
        oscillator.frequency.setValueAtTime(previousFrequency, time);
        oscillator.frequency.linearRampToValueAtTime(frequency, time + slideTime);
        subOscillator.frequency.setValueAtTime(previousFrequency / 2, time);
        subOscillator.frequency.linearRampToValueAtTime(frequency / 2, time + slideTime);
      } else {
        oscillator.frequency.setValueAtTime(frequency, time);
        subOscillator.frequency.setValueAtTime(frequency / 2, time);
      }
    }
    if (hasPatchCable(current.patchbay.cables, "seq.pitch", "vco2.pitch")) {
      const { octave, semitone, fine } = current.modules.vco2;
      graph.currentNoteFrequency = note.frequency;
      secondVco.frequency.setValueAtTime(note.frequency * 2 ** (octave + semitone / 12 + fine / 1200), time);
    }
    if (hasPatchCable(current.patchbay.cables, "seq.gate", "env.gate")) {
      for (const parameter of ["attack", "decay", "sustain", "release"]) {
        if (!hasPatchCable(cables, "env.cv", `env.${parameter}`)) continue;
        const maximum = parameter === "sustain" ? 1 : 3;
        const modulation = envelopeCv.getValueAtTime(time) * maximum * 0.25;
        envelope[parameter] = Math.min(maximum, current[parameter] + modulation);
        envelopeCv[parameter] = envelope[parameter];
      }
      envelope.triggerAttackRelease(interval * 0.8, time, velocity);
      envelopeCv.triggerAttackRelease(interval * 0.8, time, velocity);
    }
    if (onNote) {
      Tone.getDraw().schedule(() => {
        if (graph.settings.bpm > 0 && !graph.settings.muted && graph.outputLevel.gain.value > 0) onNote(note);
      }, time);
    }
    index++;
  }, "8n"));
  loop.start(0);
  let drumIndex = 0;
  const drumLoop = keep(new Tone.Loop(time => {
    const current = graph.settings;
    if (current.bpm === 0) return;
    const step = drumIndex++ % 16;
    for (const [name, drum] of Object.entries(drums)) {
      if (!current.drums[name][step]) continue;
      if (name === "kick") drum.triggerAttackRelease("C1", 0.05, time);
      else drum.triggerAttackRelease(0.03, time);
      if (hasPatchCable(cables, `drums.${name}.gate`, "env.gate")) {
        envelope.triggerAttackRelease(15 / current.bpm * 0.8, time);
        envelopeCv.triggerAttackRelease(15 / current.bpm * 0.8, time);
      }
    }
  }, "16n"));
  drumLoop.start(0);
  transport.start(startTime);
  graph.transport = transport;
  graph.loop = loop;
  applyModularSettings(graph, settings);
  return graph;
}

function applyModularSettings(graph, settings) {
  if (graph.settings.bpm !== 0 && settings.bpm === 0) {
    const time = Tone.now();
    graph.envelope.cancel(time);
    graph.envelope.triggerRelease(time);
    graph.envelopeCv.cancel(time);
    graph.envelopeCv.triggerRelease(time);
  }
  graph.settings = settings;
  validatePlan(hasMoleculeSource(settings) ? graph.plan
    : { atoms: [], peaks: [], background: [] }, settings, Tone.getContext().sampleRate);
  graph.master.gain.value = settings.muted ? 0 : settings.master * 0.65;
  graph.filter.type = settings.filter.type;
  graph.filter.frequency.value = settings.filter.cutoff;
  graph.filter.Q.value = settings.filter.q;
  graph.filter.rolloff = settings.filter.slope;
  graph.dry.gain.value = settings.filter.enabled ? 0 : 1;
  graph.filtered.gain.value = settings.filter.enabled ? 1 : 0;
  for (const id of ["vcf2", "vcf3"]) {
    const config = settings.modules[id];
    const module = graph.extraFilters[id];
    module.node.type = config.type;
    module.node.frequency.value = config.cutoff;
    module.node.Q.value = config.q;
    module.node.rolloff = config.slope;
    module.bypass.gain.value = config.enabled ? 0 : 1;
    module.wet.gain.value = config.enabled ? 1 : 0;
  }
  graph.eq.low.value = settings.eq.low;
  graph.eq.mid.value = settings.eq.mid;
  graph.eq.high.value = settings.eq.high;
  graph.eq.lowFrequency.value = settings.eq.lowFrequency;
  graph.eq.highFrequency.value = settings.eq.highFrequency;
  graph.distortion.distortion = settings.fx.distortion.amount;
  if (graph.modulatedDistortion) graph.modulatedDistortion.distortion = settings.fx.distortion.amount;
  for (const { sourceId, targetId, gain, amount } of graph.effectCvGains) {
    const base = targetId.startsWith("eq.") ? 10 ** (settings.eq[targetId.slice(3)] / 20)
      : targetId === "vcf.resonance" ? settings.filter.q
      : targetId === "output.level" ? (settings.muted ? 0 : settings.master * 0.65)
      : targetId === "vcf.cutoff" ? Math.min(1, (settings.filter.cutoff - 40) / 4000,
        (18000 - settings.filter.cutoff) / 4000) : 1;
    const depth = sourceId === "lfo.cv" ? settings.synth.lfo.depth :
      sourceId === "lfo2.cv" ? settings.modules.lfo2.depth :
      sourceId === "lfo3.cv" ? settings.modules.lfo3.depth : 1;
    gain.gain.value = amount * base * depth;
  }
  graph.distortion.wet.value = settings.fx.distortion.enabled ? settings.fx.distortion.mix : 0;
  graph.chorus.frequency.value = settings.fx.chorus.rate;
  graph.chorus.depth = settings.fx.chorus.depth;
  graph.chorus.wet.value = settings.fx.chorus.enabled ? settings.fx.chorus.mix : 0;
  graph.phaser.frequency.value = settings.fx.phaser.rate;
  graph.phaser.wet.value = settings.fx.phaser.enabled ? settings.fx.phaser.mix : 0;
  graph.delay.delayTime.value = settings.fx.delay.sync && settings.bpm > 0
    ? Math.min(1.95, 60 / settings.bpm / 2) : settings.fx.delay.time;
  graph.delay.feedback.value = settings.fx.delay.feedback;
  graph.delay.wet.value = settings.fx.delay.enabled ? settings.fx.delay.mix : 0;
  graph.reverb.roomSize.value = settings.fx.reverb.room;
  graph.reverb.wet.value = settings.fx.reverb.enabled ? settings.fx.reverb.mix : 0;
  graph.gate.frequency.value = settings.bpm / 60 * settings.fx.gate.division;
  graph.gate.depth.value = settings.fx.gate.depth;
  graph.gate.wet.value = settings.fx.gate.enabled ? 1 : 0;
  graph.lfo.frequency.value = settings.synth.lfo.rate;
  graph.lfo.type = settings.synth.lfo.waveform;
  graph.lfo.amplitude.value = settings.synth.lfo.enabled ? 1 : 0;
  for (const id of ["lfo2", "lfo3"]) {
    graph.extraLfos[id].frequency.value = settings.modules[id].rate;
    graph.extraLfos[id].type = settings.modules[id].waveform;
    graph.extraLfos[id].amplitude.value = settings.modules[id].enabled ? 1 : 0;
  }
  graph.lfoFilterGain.gain.value = Math.min(settings.synth.lfo.depth * 5000,
    settings.filter.cutoff - 40, 18000 - settings.filter.cutoff);
  graph.lfoPitchGain.gain.value = settings.synth.lfo.depth * 1200;
  graph.lfoVcaGain.gain.value = settings.synth.lfo.depth * 0.35;
  const vcoGain = settings.patchbay.source === "both" ? 0.35 : 0.5;
  graph.oscillatorGain.gain.value = hasVcoSource(settings) ? vcoGain * settings.synth.vco.level : 0;
  graph.secondVcoGain.gain.value = hasVcoSource(settings) ? vcoGain * settings.modules.vco2.level : 0;
  graph.secondVco.type = settings.modules.vco2.waveform;
  if (settings.modules.vco2.waveform === "pulse") graph.secondVco.width.value = settings.modules.vco2.pulseWidth * 2 - 1;
  const { octave, semitone, fine } = settings.modules.vco2;
  graph.secondVco.frequency.value = graph.currentNoteFrequency * 2 ** (octave + semitone / 12 + fine / 1200);
  graph.subGain.gain.value = hasVcoSource(settings) ? settings.synth.subLevel * vcoGain : 0;
  graph.vca.gain.value = hasPatchCable(settings.patchbay.cables, "env.cv", "vca.level") ? 0 : 1;
  graph.vcaOutput.gain.value = settings.synth.vca.level;
  graph.noise.type = settings.synth.noiseType;
  graph.noiseGain.gain.value = settings.synth.noiseLevel * 0.1;
  for (const source of graph.moleculeSources) {
    source.gain.gain.value = source.base * layerGain(settings, source.layer);
    source.oscillator.type = settings.waveform;
    if (settings.waveform === "pulse") source.oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
  }
  for (const { panner, layer } of graph.moleculePanners) {
    panner.pan.value = settings.layers[layer].pan;
  }
  graph.envelopeCv.attack = settings.attack;
  graph.envelopeCv.decay = settings.decay;
  graph.envelopeCv.sustain = settings.sustain;
  graph.envelopeCv.release = settings.release;
  graph.envelope.attack = settings.attack;
  graph.envelope.decay = settings.decay;
  graph.envelope.sustain = settings.sustain;
  graph.envelope.release = settings.release;
  graph.filterEnvelopeGain.gain.value = settings.acid.amount * (18000 - settings.filter.cutoff);
  for (const route of graph.boundedCv) {
    const active = !route.enabled || route.enabled(settings);
    const value = active ? route.value(settings) : 0;
    route.target.value = 0;
    route.base.value = (value - route.min) / (route.max - route.min) / 2 - 0.25;
    for (const { sourceId, gain } of route.gains) {
      const depth = sourceId === "lfo.cv" ? settings.synth.lfo.depth :
        sourceId === "lfo2.cv" ? settings.modules.lfo2.depth :
        sourceId === "lfo3.cv" ? settings.modules.lfo3.depth : 1;
      gain.gain.value = active ? 0.2 * depth : 0;
    }
  }
  if (graph.transport) graph.transport.bpm.value = Math.max(1, settings.bpm);
  graph.oscillator.type = settings.waveform;
  if (settings.waveform === "pulse") graph.oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
  if (hasVcoSource(settings)) {
    graph.oscillator.frequency.value = graph.currentNoteFrequency * vcoPitchRatio(settings);
    graph.subOscillator.frequency.value = graph.currentNoteFrequency * vcoPitchRatio(settings) / 2;
  }
}

function applySettings(graph, settings) {
  if (graph.modular) {
    applyModularSettings(graph, settings);
    return;
  }
  if (graph.melodyEnvelope && settings.bpm === 0 && graph.settings.bpm !== 0) {
    const time = Tone.now();
    graph.melodyEnvelope.cancel(time);
    graph.melodyEnvelope.triggerRelease(time);
  }
  graph.settings = settings;
  const plan = graph.sequence ? { ...graph.plan, [graph.sequence.layer]: [] } : graph.plan;
  validatePlan(plan, settings, Tone.getContext().sampleRate);
  graph.master.gain.value = settings.muted ? 0 : settings.master * 0.65;
  graph.filter.type = settings.filter.type;
  graph.filter.frequency.value = settings.filter.cutoff;
  graph.filter.Q.value = settings.filter.q;
  graph.filter.rolloff = settings.filter.slope;
  graph.filterEnvelope.decay = settings.acid.decay;
  graph.filterEnvelopeGain.gain.value = settings.acid.amount * (18000 - settings.filter.cutoff);
  graph.vcfEnvelope.attack = settings.synth.filterEnvelope.attack;
  graph.vcfEnvelope.decay = settings.synth.filterEnvelope.decay;
  graph.vcfEnvelope.sustain = settings.synth.filterEnvelope.sustain;
  graph.vcfEnvelope.release = settings.synth.filterEnvelope.release;
  graph.vcfEnvelopeGain.gain.value = settings.filter.enabled && settings.synth.filterEnvelope.enabled
    ? settings.synth.filterEnvelope.amount * (18000 - settings.filter.cutoff) : 0;
  graph.dry.gain.value = settings.filter.enabled ? 0 : 1;
  graph.filtered.gain.value = settings.filter.enabled ? 1 : 0;
  graph.eq.low.value = settings.eq.low;
  graph.eq.mid.value = settings.eq.mid;
  graph.eq.high.value = settings.eq.high;
  graph.eq.lowFrequency.value = settings.eq.lowFrequency;
  graph.eq.highFrequency.value = settings.eq.highFrequency;
  graph.distortion.distortion = settings.fx.distortion.amount;
  graph.distortion.wet.value = settings.fx.distortion.enabled ? settings.fx.distortion.mix : 0;
  graph.chorus.frequency.value = settings.fx.chorus.rate;
  graph.chorus.depth = settings.fx.chorus.depth;
  graph.chorus.wet.value = settings.fx.chorus.enabled ? settings.fx.chorus.mix : 0;
  graph.phaser.frequency.value = settings.fx.phaser.rate;
  graph.phaser.wet.value = settings.fx.phaser.enabled ? settings.fx.phaser.mix : 0;
  graph.delay.delayTime.value = settings.fx.delay.sync && settings.bpm > 0 ? Math.min(1.95, 60 / settings.bpm / 2) : settings.fx.delay.time;
  graph.delay.feedback.value = settings.fx.delay.feedback;
  graph.delay.wet.value = settings.fx.delay.enabled ? settings.fx.delay.mix : 0;
  graph.reverb.roomSize.value = settings.fx.reverb.room;
  graph.reverb.wet.value = settings.fx.reverb.enabled ? settings.fx.reverb.mix : 0;
  graph.gate.frequency.value = settings.bpm / 60 * settings.fx.gate.division;
  graph.gate.depth.value = settings.fx.gate.depth;
  graph.gate.wet.value = settings.fx.gate.enabled ? 1 : 0;
  graph.lfo.frequency.value = settings.synth.lfo.rate;
  graph.lfo.type = settings.synth.lfo.waveform;
  const lfoAmplitude = !settings.synth.lfo.enabled ? 0 :
    settings.synth.lfo.target === "filter"
      ? Math.min(settings.synth.lfo.depth,
        Math.max(0, settings.filter.cutoff - 40) / 5000,
        Math.max(0, 18000 - settings.filter.cutoff) / 5000)
      : settings.synth.lfo.depth;
  graph.lfo.amplitude.value = lfoAmplitude;
  for (const { gain, base } of graph.subGains) gain.gain.value = base * settings.synth.subLevel;
  for (const { noise, gain } of graph.layerNoises) {
    noise.type = settings.synth.noiseType;
    gain.gain.value = settings.synth.noiseLevel * 0.1;
  }
  if (graph.melodyNoise) {
    graph.melodyNoise.type = settings.synth.noiseType;
    graph.melodyNoiseGain.gain.value = settings.synth.noiseLevel * 0.1;
  }
  if (graph.transport) graph.transport.bpm.value = Math.max(1, settings.bpm);
  if (graph.melodyEnvelope) {
    graph.melodyEnvelope.attack = settings.attack;
    graph.melodyEnvelope.decay = settings.decay;
    graph.melodyEnvelope.sustain = settings.sustain;
    graph.melodyEnvelope.release = settings.release;
  }
  for (const [name, layer] of Object.entries(graph.layers)) {
    layer.gain.gain.value = layerGain(settings, name);
    layer.pan.pan.value = settings.layers[name].pan;
    layer.envelope.attack = settings.attack;
    layer.envelope.decay = settings.decay;
    layer.envelope.sustain = settings.sustain;
    layer.envelope.release = settings.release;
  }
  for (const oscillator of graph.mainOscillators) {
    oscillator.type = settings.waveform;
    if (settings.waveform === "pulse") oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
  }
  if (graph.vcoSequence) {
    const frequency = graph.currentNoteFrequency * vcoPitchRatio(settings);
    graph.sequenceOscillator.frequency.value = frequency;
    graph.sequenceSubOscillator.frequency.value = frequency / 2;
    graph.vcoSequenceGain.gain.value = 0.5 * settings.synth.vco.level;
    graph.melodyVcaGain.gain.value = settings.synth.vca.level;
  }
}

function disposeGraph(graph) {
  for (const node of graph.nodes.reverse()) node.dispose();
}

export class AudioEngine {
  graph = null;
  previewGraph = null;
  generation = 0;
  previewGeneration = 0;

  spectrum() {
    return (this.graph || this.previewGraph)?.analyser.getValue() || null;
  }

  async play(counts, spectrum, settings, onNote = null) {
    const generation = this.generation;
    await Tone.start();
    if (generation !== this.generation) return;
    const modular = settings.mode === "modular";
    const plan = modular && !hasMoleculeSource(settings)
      ? { atoms: [], peaks: [], background: [] } : voicePlan(counts, spectrum);
    const sequence = settings.mode === "melody" ? melodySequence(counts, spectrum, settings) :
      settings.mode === "sequencer" || modular ? sequencerSequence(settings.sequencer) : null;
    if (modular) {
      const patchError = modularPatchError(settings);
      if (patchError) throw new Error(patchError);
    }
    const drumsActive = modular && activeDrums(settings);
    if (sequence && !sequence.notes.some(note => note.enabled !== false) && !drumsActive) {
      throw new Error(sequence.kind === "sequencer"
        ? "Enable at least one sequencer step."
        : "Enable IR peaks or atoms for the melody.");
    }
    validatePlan(sequence && !modular ? { ...plan, [sequence.layer]: [] } : plan,
      settings, Tone.getContext().sampleRate);
    const audibleVoices = Object.values(plan).some((voices, index) =>
      voices.length && layerGain(settings, ["atoms", "peaks", "background"][index]) > 0);
    const audibleSequence = sequence && !modular && layerGain(settings, sequence.layer) > 0 &&
      (sequence.kind !== "sequencer" || settings.synth.vco.level > 0 ||
        settings.synth.subLevel > 0 || settings.synth.noiseLevel > 0);
    const audibleModular = modular &&
      ((hasVcoSource(settings) && vcoSourceAudible(settings)) ||
        (hasMoleculeSource(settings) && moleculeSourceAudible(plan, settings)));
    if (!audibleVoices && !audibleSequence && !audibleModular && !drumsActive) {
      throw new Error("No audio voices enabled. Select atoms or a valid IR spectrum.");
    }
    this.stop();
    const currentGeneration = this.generation;
    const onCurrentNote = note => { if (currentGeneration === this.generation) onNote?.(note); };
    this.graph = modular
      ? createModularGraph(plan, settings, Tone.now() + 0.03, null, sequence, onCurrentNote)
      : createGraph(plan, settings, Tone.now() + 0.03, null, sequence, onCurrentNote);
  }

  update(settings) {
    if (this.graph) applySettings(this.graph, settings);
    if (this.previewGraph) applySettings(this.previewGraph, settings);
  }

  stop() {
    this.generation++;
    this.previewGeneration++;
    if (this.previewGraph) disposeGraph(this.previewGraph);
    this.previewGraph = null;
    const graph = this.graph;
    this.graph = null;
    if (graph) {
      if (graph.transport) graph.transport.stop();
      graph.master.gain.rampTo(0, 0.02);
      setTimeout(() => disposeGraph(graph), 60);
    }
  }

  async preview(element, settings) {
    const generation = this.generation;
    const previewGeneration = ++this.previewGeneration;
    await Tone.start();
    if (generation !== this.generation || previewGeneration !== this.previewGeneration) return;
    if (element.frequency >= Tone.getContext().sampleRate / 2) {
      throw new Error(`${element.symbol}: ${element.frequency.toFixed(1)} Hz exceeds the audio device Nyquist limit.`);
    }
    if (this.previewGraph) disposeGraph(this.previewGraph);
    const graph = createGraph({
      atoms: [{ frequency: element.frequency, strength: 1 }],
      peaks: [], background: [],
    }, settings, Tone.now() + 0.03);
    this.previewGraph = graph;
    setTimeout(() => {
      if (this.previewGraph === graph) {
        graph.master.gain.rampTo(0, 0.02);
        this.previewGraph = null;
        setTimeout(() => disposeGraph(graph), 60);
      }
    }, 500);
  }

  async exportWav(counts, spectrum, settings) {
    const modular = settings.mode === "modular";
    const plan = modular && !hasMoleculeSource(settings)
      ? { atoms: [], peaks: [], background: [] } : voicePlan(counts, spectrum);
    const sequence = settings.mode === "melody" ? melodySequence(counts, spectrum, settings) :
      settings.mode === "sequencer" || modular ? sequencerSequence(settings.sequencer) : null;
    const drumsActive = modular && activeDrums(settings);
    const bassActive = sequence?.notes.some(note => note.enabled !== false);
    let duration = sequence ? (bassActive ? melodyDuration(sequence, settings.bpm) : 0) : settings.duration;
    if (drumsActive) {
      if (settings.bpm === 0) throw new Error("Set BPM above 0 to export.");
      duration = Math.max(duration, 16 * 15 / settings.bpm);
      if (duration > 60) throw new Error("Sequence exceeds 60 seconds. Increase BPM for WAV export.");
    } else if (sequence && !bassActive) {
      melodyDuration(sequence, settings.bpm);
    }
    if (modular) {
      const patchError = modularPatchError(settings);
      if (patchError) throw new Error(patchError);
    }
    validatePlan(sequence && !modular ? { ...plan, [sequence.layer]: [] } : plan, settings, 44100);
    const audibleVoices = Object.entries(plan).some(([name, voices]) => voices.length && layerGain(settings, name) > 0);
    const audibleSequence = sequence && !modular && layerGain(settings, sequence.layer) > 0 &&
      (sequence.kind !== "sequencer" || settings.synth.vco.level > 0 ||
        settings.synth.subLevel > 0 || settings.synth.noiseLevel > 0);
    const audibleModular = modular &&
      ((hasVcoSource(settings) && vcoSourceAudible(settings)) ||
        (hasMoleculeSource(settings) && moleculeSourceAudible(plan, settings)));
    if (!audibleVoices && !audibleSequence && !audibleModular && !drumsActive) {
      throw new Error("No audio voices enabled for export.");
    }
    const originalContext = Tone.getContext();
    try {
      const buffer = await Tone.Offline(() => {
        if (modular) createModularGraph(plan, settings, 0, duration, sequence);
        else createGraph(plan, settings, 0, duration, sequence);
      }, duration, 2, 44100);
      return encodeWav(buffer.get());
    } finally {
      if (Tone.getContext() !== originalContext) Tone.setContext(originalContext);
    }
  }
}

export function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const bytes = new ArrayBuffer(44 + length * channels * 2);
  const view = new DataView(bytes);
  const string = (offset, value) => [...value].forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)));
  string(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true);
  string(8, "WAVE"); string(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  string(36, "data"); view.setUint32(40, length * channels * 2, true);
  const arrays = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  let offset = 44;
  for (let frame = 0; frame < length; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, arrays[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(bytes);
}
