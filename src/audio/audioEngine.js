import * as Tone from "tone";
import { atomVoices } from "./atomSounds.js";
import { irVoices } from "./irSounds.js";
import { backgroundVoices } from "./backgroundSound.js";
import { melodyDuration, melodySequence, sequencerNote, sequencerSequence } from "./melody.js";
import { hasModularAudioPath, hasPatchCable, initialPatchCables, legacyMixerChannels, mixerChannelCount, vcaMixerChannelCount } from "./patchbay.js";

const initialSequencerSteps = [0, 0, 7, 0, 3, 0, 7, 10, 0, 0, 7, 0, 3, 0, 7, 5];

export const initialAudioSettings = {
  master: 1, muted: false, waveform: "sine",
  attack: 0.05, decay: 0.2, sustain: 0.8, release: 0.3,
  duration: 8, bpm: 150, mode: "spectrum",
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
    vca2: { level: 1 }, vca3: { level: 1 },
    vcaMixer: { levels: Array(vcaMixerChannelCount).fill(1) },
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
  drumLevels: { kick: 1, snare: 1, closedHat: 1, openHat: 1 },
  drumAccents: Array(16).fill(false),
  drumAccentVolume: 1.5,
  mixer: { channels: Array.from({ length: mixerChannelCount }, () => ({ gain: 1, level: 1, pan: 0 })),
    gain: 1, level: 1, pan: 0 },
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
  // Oktava, poluton i cent dijele se u jedinstven 1V/oct množitelj visine.
  return 2 ** (octave + semitone / 12 + fine / 1200);
}

function vcoSourceAudible(settings) {
  const cables = settings.patchbay.cables;
  const connected = from => hasModularAudioPath(cables, from);
  const canOpen = (level, target) => level > 0 || cables.some(cable => cable.to === target);
  return (canOpen(settings.synth.vco.level, "vco.level") && connected("vco.out")) ||
    (canOpen(settings.modules.vco2.level, "vco2.level") && connected("vco2.out")) ||
    (canOpen(settings.synth.subLevel, "sub.level") && connected("sub.out")) ||
    (canOpen(settings.synth.noiseLevel, "noise.level") && connected("noise.out"));
}

function moleculeSourceAudible(plan, settings) {
  const cables = settings.patchbay.cables;
  const connected = from => hasModularAudioPath(cables, from);
  const aggregate = connected("molecule.out");
  return ["atoms", "peaks", "background"].some(layer => {
    const port = `molecule.${layer === "atoms" ? "atoms" : layer}.out`;
    const config = settings.layers[layer];
    const active = config.enabled && (!Object.values(settings.layers).some(item => item.enabled && item.solo) || config.solo);
    return (aggregate || connected(port)) && plan[layer].length > 0 && active &&
      (config.volume > 0 || cables.some(cable => cable.to === `molecule.${layer}.volume`));
  });
}

function activeDrumGate(settings) {
  const cables = settings.patchbay.cables;
  const activeTrack = name => settings.drums[name].some(Boolean);
  const accentInputActive = hasPatchCable(cables, "tempo.clock", "drums.accent.in") ||
    (hasPatchCable(cables, "seq.gate", "drums.accent.in") &&
      settings.sequencer.steps.slice(0, settings.sequencer.length).some(step => step.enabled)) ||
    (hasPatchCable(cables, "drums.gate", "drums.accent.in") &&
      Object.keys(settings.drums).some(activeTrack)) ||
    Object.keys(settings.drums).some(name =>
      activeTrack(name) && hasPatchCable(cables, `drums.${name}.gate`, "drums.accent.in"));
  return Object.keys(settings.drums).some(name =>
    activeTrack(name) && (hasPatchCable(cables, `drums.${name}.gate`, "env.gate") ||
      hasPatchCable(cables, "drums.gate", "env.gate"))) ||
    (hasPatchCable(cables, "drums.accent.out", "env.gate") &&
      (settings.drumAccents.some(Boolean) || accentInputActive));
}

function activeDrumAudio(settings) {
  const cables = settings.patchbay.cables;
  const sumPath = hasModularAudioPath(cables, "drums.out");
  return Object.entries(settings.drums).some(([name, steps]) =>
    steps.some(Boolean) && (sumPath || hasModularAudioPath(cables, `drums.${name}.out`)));
}

function activeDrums(settings) {
  return activeDrumAudio(settings) ||
    (activeDrumGate(settings) && hasModularAudioPath(settings.patchbay.cables, settings.patchbay.source));
}

function bassSourceAudible(settings) {
  return hasModularAudioPath(settings.patchbay.cables, "seq.audio") &&
    settings.sequencer.steps.slice(0, settings.sequencer.length).some(step => step.enabled);
}

function modularPatchError(settings) {
  if (activeDrumAudio(settings) || bassSourceAudible(settings)) return "";
  if (!hasModularAudioPath(settings.patchbay.cables, settings.patchbay.source) ||
      (!hasPatchCable(settings.patchbay.cables, "seq.gate", "env.gate") &&
        !hasPatchCable(settings.patchbay.cables, "tempo.clock", "env.gate") && !activeDrumGate(settings)) ||
      (hasVcoSource(settings) &&
        !hasPatchCable(settings.patchbay.cables, "seq.pitch", "vco.pitch") &&
        !hasPatchCable(settings.patchbay.cables, "seq.pitch", "vco2.pitch"))) {
    const pitch = hasVcoSource(settings) ? " and SEQ PITCH → VCO or VCO 2" : "";
    return `Connect an audio path to OUTPUT, a gate (SEQ, TEMPO or drums) → ADSR${pitch}.`;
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
    // Snaga glasova normalizira se zbrojem jakosti sloja kako skup ne bi prekoračio izlaz.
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

function createModularGraph(plan, settings, startTime, stopTime, sequence, onNote = null,
  { musicEnabled = true, bassEnabled = musicEnabled, drumsEnabled = true, onDrumStep = null } = {}) {
  const nodes = [];
  const keep = node => { nodes.push(node); return node; };
  const cables = settings.patchbay.cables;
  const cvMonitors = new Map();
  const cvSampled = {};
  const monitorCv = (id, source, scale, convert) => {
    if (stopTime !== null || cvMonitors.has(id)) return;
    const attenuator = keep(new Tone.Gain(1 / scale));
    const analyser = keep(new Tone.Analyser("waveform", 32));
    source.chain(attenuator, analyser);
    cvMonitors.set(id, { analyser, scale, convert });
  };
  const master = keep(new Tone.Gain(settings.muted ? 0 : settings.master * 0.65)).toDestination();
  const analyser = keep(new Tone.Analyser("fft", 64));
  master.connect(analyser);
  const mixerBus = keep(new Tone.Gain());
  const mixerGain = keep(new Tone.Gain(settings.mixer.gain));
  const mixerPan = keep(new Tone.Panner({ pan: settings.mixer.pan, channelCount: 2 }));
  const mixer = keep(new Tone.Gain(settings.mixer.level));
  mixerBus.chain(mixerGain, mixerPan, mixer);
  const createMeter = node => {
    if (stopTime !== null) return null;
    const meter = keep(new Tone.Meter({ normalRange: true, channelCount: 2 }));
    node.connect(meter);
    return meter;
  };
  const mixerMasterMeter = createMeter(mixer);
  const activeMixerChannels = new Set(cables.flatMap(({ from, to }) => {
    if (to === "mixer.in") return [legacyMixerChannels[from]];
    const match = /^mixer\.ch(\d+)\.(?:in|gain|level|pan)$/.exec(to);
    return match ? [Number(match[1]) - 1] : [];
  }));
  const mixerChannels = settings.mixer.channels.map((channel, index) => {
    if (!activeMixerChannels.has(index)) return null;
    const input = keep(new Tone.Gain(channel.gain));
    const fader = keep(new Tone.Gain(channel.level));
    const pan = keep(new Tone.Panner({ pan: channel.pan, channelCount: 2 }));
    input.chain(fader, pan, mixerBus);
    const meter = createMeter(pan);
    return { input, fader, pan, meter };
  });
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
  const extraVcas = Object.fromEntries(["vca2", "vca3"].map(id =>
    [id, keep(new Tone.Gain(settings.modules[id].level))]));
  const vcaMixer = keep(new Tone.Gain());
  const vcaMixerChannels = settings.modules.vcaMixer.levels.map(level => {
    const channel = keep(new Tone.Gain(level));
    channel.connect(vcaMixer);
    return channel;
  });
  const outputLevel = keep(new Tone.Gain(1));
  const drumBus = keep(new Tone.Gain());
  const bassSynth = cables.some(cable => cable.from === "seq.audio")
    ? keep(new Tone.Synth({ oscillator: { type: settings.waveform }, envelope: {
      attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
    } })) : null;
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
  const drumOutputs = Object.fromEntries(Object.entries(drums).map(([name, drum]) => {
    const output = keep(new Tone.Gain(settings.drumLevels[name] * 0.15));
    // Half-velocity normal hits retain their original level while accents can reach twice that level.
    drum.chain(keep(new Tone.Gain(2)), output, drumBus);
    return [name, output];
  }));
  const eq = keep(new Tone.EQ3({ low: settings.eq.low, mid: settings.eq.mid, high: settings.eq.high,
    lowFrequency: settings.eq.lowFrequency, highFrequency: settings.eq.highFrequency }));
  const distortion = keep(new Tone.Distortion({ distortion: settings.fx.distortion.amount, wet: 0 }));
  let chorus = null;
  let chorusInput;
  let chorusOutput;
  let chorusRate;
  let chorusWet;
  let chorusDepthGain = null;
  if (cables.some(cable => cable.to === "chorus.depth")) {
    chorusInput = keep(new Tone.Gain());
    const split = keep(new Tone.Split());
    const merge = keep(new Tone.Merge());
    const crossfade = keep(new Tone.CrossFade(0));
    chorusOutput = crossfade;
    chorusWet = crossfade.fade;
    chorusRate = keep(new Tone.Signal(settings.fx.chorus.rate));
    chorusDepthGain = keep(new Tone.Signal(settings.fx.chorus.depth * 0.0035));
    chorusInput.connect(crossfade.a);
    chorusInput.connect(split);
    merge.connect(crossfade.b);
    for (let channel = 0; channel < 2; channel++) {
      const delayNode = keep(new Tone.Delay({ delayTime: 0.0035, maxDelay: 0.01 }));
      const modulation = keep(new Tone.LFO({ frequency: settings.fx.chorus.rate,
        min: -1, max: 1, phase: channel * 180 }).start(startTime));
      const modulationGain = keep(new Tone.Gain(0));
      chorusRate.connect(modulation.frequency);
      modulation.chain(modulationGain, delayNode.delayTime);
      chorusDepthGain.connect(modulationGain.gain);
      split.connect(delayNode, channel, 0);
      delayNode.connect(merge, 0, channel);
    }
  } else {
    chorus = keep(new Tone.Chorus({ frequency: settings.fx.chorus.rate, depth: settings.fx.chorus.depth, wet: 0 })).start(startTime);
    chorusInput = chorus;
    chorusOutput = chorus;
    chorusRate = chorus.frequency;
    chorusWet = chorus.wet;
  }
  const phaser = keep(new Tone.Phaser({ frequency: settings.fx.phaser.rate, stages: 4, wet: 0 }));
  const delay = keep(new Tone.FeedbackDelay({ delayTime: settings.fx.delay.time, maxDelay: 2, wet: 0 }));
  const reverb = keep(new Tone.Freeverb({ roomSize: settings.fx.reverb.room, wet: 0 }));
  const gate = keep(new Tone.Tremolo({ frequency: settings.bpm / 60 * settings.fx.gate.division,
    type: "square", depth: settings.fx.gate.depth, spread: 0, wet: 0 })).start(startTime);
  eq.chain(distortion, chorusInput);
  chorusOutput.chain(phaser, delay, reverb, gate, master);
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
  const noiseGain = keep(new Tone.Gain(hasVcoSource(settings) ? settings.synth.noiseLevel * 0.1 : 0));
  noise.connect(noiseGain);
  const moleculeBus = keep(new Tone.Gain());
  const moleculeLayerBuses = {};
  const moleculeSources = [];
  const moleculePanners = [];
  const moleculeLevels = {};
  if (hasMoleculeSource(settings)) {
    for (const layer of ["atoms", "peaks", "background"]) {
      const voices = plan[layer].filter(voice => voice.frequency < Tone.getContext().sampleRate / 2);
      const total = voices.reduce((sum, voice) => sum + voice.strength, 0) || 1;
      const layerBus = keep(new Tone.Gain());
      const layerLevel = keep(new Tone.Gain(layerGain(settings, layer)));
      const panner = keep(new Tone.Panner(settings.layers[layer].pan));
      layerBus.chain(layerLevel, panner, moleculeBus);
      moleculeLevels[layer] = layerLevel;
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
  const lfoDepths = Object.fromEntries([["lfo", lfo], ...Object.entries(extraLfos)].map(([id, source]) => {
    const gain = keep(new Tone.Gain(id === "lfo" ? settings.synth.lfo.depth : settings.modules[id].depth));
    source.connect(gain);
    return [id, gain];
  }));
  const lfoFilterGain = keep(new Tone.Gain(Math.min(5000,
    settings.filter.cutoff - 40, 18000 - settings.filter.cutoff)));
  const lfoPitchGain = keep(new Tone.Gain(1200));
  const lfoVcaGain = keep(new Tone.Gain(0.35));
  if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vcf.cutoff")) {
    lfoDepths.lfo.connect(lfoFilterGain);
    lfoFilterGain.connect(filter.frequency);
  }
  if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vco.pitch")) {
    lfoDepths.lfo.connect(lfoPitchGain);
    lfoPitchGain.connect(oscillator.detune);
    lfoPitchGain.connect(subOscillator.detune);
  }
  if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vca.level")) {
    lfoDepths.lfo.connect(lfoVcaGain);
    lfoVcaGain.connect(vca.gain);
  }
  const envelopeCv = keep(new Tone.Envelope({
    attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
  }));
  const cvSources = [["lfo.cv", lfoDepths.lfo], ["lfo2.cv", lfoDepths.lfo2],
    ["lfo3.cv", lfoDepths.lfo3], ["env.cv", envelopeCv]];
  const filterEnvelopeGain = keep(new Tone.Gain(settings.acid.amount * (18000 - settings.filter.cutoff)));
  if (hasPatchCable(cables, "env.cv", "vcf.cutoff")) {
    envelopeCv.chain(filterEnvelopeGain, filter.frequency);
  }
  if (hasPatchCable(cables, "env.cv", "vca.level")) envelopeCv.connect(vca.gain);
  const acidEnvelope = keep(new Tone.Envelope({ attack: 0.005, decay: settings.acid.decay, sustain: 0, release: 0.005 }));
  const acidGain = keep(new Tone.Gain(settings.acid.enabled && settings.filter.enabled
    ? settings.acid.amount * (18000 - settings.filter.cutoff) : 0));
  acidEnvelope.chain(acidGain, filter.frequency);
  const vcfEnvelope = keep(new Tone.Envelope(settings.synth.filterEnvelope));
  const vcfEnvelopeGain = keep(new Tone.Gain(settings.synth.filterEnvelope.enabled && settings.filter.enabled
    ? settings.synth.filterEnvelope.amount * (18000 - settings.filter.cutoff) : 0));
  vcfEnvelope.chain(vcfEnvelopeGain, filter.frequency);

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
  for (const [sourceId, source] of cvSources) {
    for (const [id, oscillatorNode] of [["vco", oscillator], ["vco", subOscillator], ["vco2", secondVco]]) {
      for (const [parameter, amount] of [["octave", 1200], ["semitone", 100], ["fine", 1]]) {
        connectEffectCv(sourceId, source, `${id}.${parameter}`, oscillatorNode.detune, amount);
      }
    }
  }
  let modulatedDistortion = null;
  let distortionAmount = null;
  if (cables.some(cable => cable.to === "distortion.drive")) {
    distortionAmount = keep(new Tone.Signal(settings.fx.distortion.amount));
    modulatedDistortion = [];
    distortion.effectSend.disconnect();
    for (let index = 0; index <= 10; index++) {
      const shape = keep(new Tone.Distortion({ distortion: index / 10, wet: 1 }));
      const gain = keep(new Tone.Gain(0));
      const weight = keep(new Tone.WaveShaper(value => Math.max(0, 1 - Math.abs(value * 10 - index)), 4097));
      distortion.effectSend.chain(shape, gain, distortion.effectReturn);
      distortionAmount.chain(weight, gain.gain);
      modulatedDistortion.push(shape);
    }
  }

  const boundedCv = [];
  const cvTargets = [
    ...["lfo", "lfo2", "lfo3"].map(id =>
      [`${id}.depth`, lfoDepths[id].gain, 0, 1,
        s => id === "lfo" ? s.synth.lfo.depth : s.modules[id].depth]),
    ...["lfo2", "lfo3"].map(id =>
      [`${id}.rate`, extraLfos[id].frequency, 0.05, 20, s => s.modules[id].rate]),
    ["vco.level", oscillatorGain.gain, 0, vcoGain, s => s.synth.vco.level * vcoGain, hasVcoSource],
    ["vco2.level", secondVcoGain.gain, 0, vcoGain, s => s.modules.vco2.level * vcoGain, hasVcoSource],
    ["sub.level", subGain.gain, 0, vcoGain, s => s.synth.subLevel * vcoGain, hasVcoSource],
    ["noise.level", noiseGain.gain, 0, 0.1, s => s.synth.noiseLevel * 0.1, hasVcoSource],
    ["acid.amount", filterEnvelopeGain.gain, 0, 17960,
      s => s.acid.amount * (18000 - s.filter.cutoff)],
    ["acid.amount", acidGain.gain, 0, 17960,
      s => s.acid.amount * (18000 - s.filter.cutoff), s => s.acid.enabled && s.filter.enabled],
    ["vcfEnvelope.amount", vcfEnvelopeGain.gain, 0, 17960,
      s => s.synth.filterEnvelope.amount * (18000 - s.filter.cutoff),
      s => s.synth.filterEnvelope.enabled && s.filter.enabled],
    ...Object.entries(drumOutputs).map(([name, output]) =>
      [`drums.${name}.level`, output.gain, 0, 0.15, s => s.drumLevels[name] * 0.15]),
    ...mixerChannels.flatMap((channel, index) => channel ? [
      [`mixer.ch${index + 1}.gain`, channel.input.gain, 0, 2, s => s.mixer.channels[index].gain],
      [`mixer.ch${index + 1}.level`, channel.fader.gain, 0, 1, s => s.mixer.channels[index].level],
      [`mixer.ch${index + 1}.pan`, channel.pan.pan, -1, 1, s => s.mixer.channels[index].pan],
    ] : []),
    ["mixer.master.gain", mixerGain.gain, 0, 2, s => s.mixer.gain],
    ["mixer.master.level", mixer.gain, 0, 1, s => s.mixer.level],
    ["mixer.master.pan", mixerPan.pan, -1, 1, s => s.mixer.pan],
    ...Object.entries(extraVcas).map(([id, node]) =>
      [`${id}.level`, node.gain, 0, 1, s => s.modules[id].level]),
    ...vcaMixerChannels.map((channel, index) =>
      [`vcaMixer.ch${index + 1}.level`, channel.gain, 0, 1, s => s.modules.vcaMixer.levels[index]]),
    ...Object.entries(moleculeLevels).flatMap(([name, level]) => [
      [`molecule.${name}.volume`, level.gain, 0, 1, s => s.layers[name].volume,
        s => s.layers[name].enabled && (!Object.values(s.layers).some(layer => layer.enabled && layer.solo) || s.layers[name].solo)],
      [`molecule.${name}.pan`, moleculePanners.find(item => item.layer === name).panner.pan, -1, 1,
        s => s.layers[name].pan],
    ]),
    ...(settings.waveform === "pulse" ? [
      ["vco.pulseWidth", oscillator.width, -0.9, 0.9, s => s.synth.pulseWidth * 2 - 1],
    ] : []),
    ...(settings.modules.vco2.waveform === "pulse" ? [
      ["vco2.pulseWidth", secondVco.width, -0.9, 0.9, s => s.modules.vco2.pulseWidth * 2 - 1],
    ] : []),
    ...["vcf2", "vcf3"].flatMap(id => [
      [`${id}.cutoff`, extraFilters[id].node.frequency, 40, 18000, s => s.modules[id].cutoff],
      [`${id}.resonance`, extraFilters[id].node.Q, 0.1, 20, s => s.modules[id].q],
    ]),
    ["lfo.rate", lfo.frequency, 0.05, 20, s => s.synth.lfo.rate],
    ["eq.lowFrequency", eq.lowFrequency, 40, 950, s => s.eq.lowFrequency],
    ["eq.highFrequency", eq.highFrequency, 1000, 12000, s => s.eq.highFrequency],
    ["distortion.mix", distortion.wet, 0, 1, s => s.fx.distortion.mix, s => s.fx.distortion.enabled],
    ...(distortionAmount ? [["distortion.drive", distortionAmount, 0, 1, s => s.fx.distortion.amount]] : []),
    ["chorus.rate", chorusRate, 0.1, 8, s => s.fx.chorus.rate],
    ["chorus.mix", chorusWet, 0, 1, s => s.fx.chorus.mix, s => s.fx.chorus.enabled],
    ...(chorusDepthGain ? [["chorus.depth", chorusDepthGain, 0, 0.0035,
      s => s.fx.chorus.depth * 0.0035]] : []),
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
      if (/^lfo[23]?\.(?:rate|depth)$/.test(id)) {
        const delay = keep(new Tone.Delay({ delayTime: 0.01, maxDelay: 0.05 }));
        source.chain(delay, gain, sum);
      } else source.chain(gain, sum);
      return { sourceId, gain };
    });
    const convert = (measured, current) => {
      if (["vco.level", "vco2.level", "sub.level"].includes(id)) {
        return measured / (current.patchbay.source === "both" ? 0.35 : 0.5);
      }
      if (id === "noise.level") return measured / 0.1;
      if (/^drums\..*\.level$/.test(id)) return measured / 0.15;
      if (id === "acid.amount" || id === "vcfEnvelope.amount") {
        const range = 18000 - current.filter.cutoff;
        return range > 0 ? measured / range : 0;
      }
      if (id.endsWith(".pulseWidth")) return (measured + 1) / 2;
      if (id === "chorus.depth") return measured / 0.0035;
      return measured;
    };
    monitorCv(id, shaper, Math.max(Math.abs(min), Math.abs(max), 1), convert);
    boundedCv.push({ target, min, max, value, enabled, base, gains });
  }

  if (cables.some(cable => cable.to === "vcf.cutoff")) {
    monitorCv("vcf.cutoff", filter.frequency, 18000, value => value);
  }
  const effectTargets = new Map();
  for (const route of effectCvGains) {
    if (route.targetId === "vcf.cutoff" || route.targetId === "vca.level") continue;
    const key = `${route.sourceId}>${route.targetId}`;
    if (!effectTargets.has(route.targetId)) effectTargets.set(route.targetId, new Map());
    const routes = effectTargets.get(route.targetId);
    if (!routes.has(key)) routes.set(key, route.gain);
  }
  for (const [id, routes] of effectTargets) {
    if (stopTime !== null) continue;
    const sum = keep(new Tone.Gain());
    for (const gain of routes.values()) gain.connect(sum);
    monitorCv(id, sum, 10000, (modulation, current) => {
      const tuning = /^(vco2?)\.(octave|semitone|fine)$/.exec(id);
      if (tuning) {
        const values = tuning[1] === "vco" ? current.synth.vco : current.modules.vco2;
        const cents = { octave: 1200, semitone: 100, fine: 1 }[tuning[2]];
        return values[tuning[2]] + modulation / cents;
      }
      if (id.startsWith("eq.")) {
        const gain = Math.abs(10 ** (current.eq[id.slice(3)] / 20) + modulation);
        return gain > 0 ? 20 * Math.log10(gain) : -18;
      }
      if (id === "vcf.resonance") return current.filter.q + modulation;
      if (id === "output.level") return (current.muted ? 0 : current.master) + modulation / 0.65;
      return modulation;
    });
  }
  if (cables.some(cable => cable.to === "vca.level") && stopTime === null) {
    const sum = keep(new Tone.Gain());
    if (hasPatchCable(cables, "env.cv", "vca.level")) envelopeCv.connect(sum);
    if (settings.synth.lfo.enabled && hasPatchCable(cables, "lfo.cv", "vca.level")) lfoVcaGain.connect(sum);
    for (const route of effectCvGains) if (route.targetId === "vca.level") route.gain.connect(sum);
    monitorCv("vca.level", sum, 1, (modulation, current) =>
      (hasPatchCable(cables, "env.cv", "vca.level") ? modulation : 1 + modulation) * current.synth.vca.level);
  }

  const ports = {
    "vco.out": oscillatorGain, "vco2.out": secondVcoGain, "sub.out": subGain, "noise.out": noiseGain, "molecule.out": moleculeBus,
    "molecule.atoms.out": moleculeLayerBuses.atoms,
    "molecule.peaks.out": moleculeLayerBuses.peaks,
    "molecule.background.out": moleculeLayerBuses.background,
    "mixer.out": mixer,
    ...Object.fromEntries(mixerChannels.map((channel, index) => [`mixer.ch${index + 1}.in`, channel?.input])),
    "env.in": envelope, "env.out": envelope,
    "vcf.in": filterInput, "vcf.out": filterOutput,
    "vcf2.in": extraFilters.vcf2.input, "vcf2.out": extraFilters.vcf2.output,
    "vcf3.in": extraFilters.vcf3.input, "vcf3.out": extraFilters.vcf3.output,
    "vca.in": vca, "vca.out": vcaOutput, "output.in": outputLevel, "drums.out": drumBus,
    "seq.audio": bassSynth,
    ...Object.fromEntries(Object.entries(extraVcas).flatMap(([id, node]) =>
      [[`${id}.in`, node], [`${id}.out`, node]])),
    ...Object.fromEntries(vcaMixerChannels.map((node, index) => [`vcaMixer.ch${index + 1}.in`, node])),
    "vcaMixer.out": vcaMixer,
    ...Object.fromEntries(Object.entries(drumOutputs).map(([name, node]) => [`drums.${name}.out`, node])),
  };
  const musicGates = [];
  for (const id of ["vco.out", "vco2.out", "sub.out", "noise.out", "molecule.out",
    "molecule.atoms.out", "molecule.peaks.out", "molecule.background.out"]) {
    if (!ports[id]) continue;
    const gate = keep(new Tone.Gain(musicEnabled ? 1 : 0));
    ports[id].connect(gate);
    ports[id] = gate;
    musicGates.push(gate);
  }
  const bassGate = keep(new Tone.Gain(bassEnabled ? 1 : 0));
  if (ports["seq.audio"]) {
    ports["seq.audio"].connect(bassGate);
    ports["seq.audio"] = bassGate;
  }
  for (const { from, to } of cables) {
    const target = to === "mixer.in" ? mixerChannels[legacyMixerChannels[from]]?.input : ports[to];
    if (ports[from] && target) ports[from].connect(target);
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
    modular: true, nodes, master, analyser, mixer, mixerGain, mixerPan, mixerChannels, mixerMasterMeter,
    musicEnabled, bassEnabled, drumsEnabled, drumStepGeneration: 0, bassStepGeneration: 0, musicGates, bassGate,
    drumOutputs, bassSynth, extraVcas, vcaMixerChannels, envelope, filter, filterInput, filterOutput,
    dry, filtered, vca, vcaOutput, outputLevel, eq, distortion, chorus, chorusRate, chorusWet, chorusDepthGain,
    phaser, delay, reverb, gate,
    oscillator, oscillatorGain, secondVco, secondVcoGain, extraFilters, extraLfos,
    subOscillator, subGain, noise, noiseGain, moleculeSources, moleculePanners, moleculeLevels,
    plan,
    lfo, lfoDepths, lfoFilterGain, lfoPitchGain, lfoVcaGain, envelopeCv, filterEnvelopeGain,
    effectCvGains, boundedCv, distortionAmount, modulatedDistortion, cvMonitors, cvSampled,
    acidEnvelope, acidGain, vcfEnvelope, vcfEnvelopeGain,
    currentNoteFrequency: sequence.notes[0].frequency, settings, sequence, transport: null,
  };
  const transport = Tone.getTransport();
  transport.bpm.value = Math.max(1, settings.bpm);
  const lfoIds = ["lfo", "lfo2", "lfo3"];
  const sampledLfos = Object.fromEntries(lfoIds.map(id => [id, { phase: 0, depth: 0 }]));
  let sampledTime = startTime;
  const waveAt = (waveform, phase) => waveform === "sine" ? Math.sin(phase * 2 * Math.PI) :
    waveform === "triangle" ? 2 / Math.PI * Math.asin(Math.sin(phase * 2 * Math.PI)) :
    waveform === "square" ? (phase === 0 ? 0 : phase < 0.5 ? 1 : -1) :
    phase < 0.5 ? 2 * phase : 2 * phase - 2;
  // LFO/ADSR izvori uzorkuju se u malim vremenskim koracima radi stabilnog zbrajanja CV signala.
  const sampleSources = (time, current) => {
    const configFor = id => id === "lfo" ? current.synth.lfo : current.modules[id];
    const valuesAt = at => Object.fromEntries([
      ["env.cv", envelopeCv.getValueAtTime(at)],
      ...lfoIds.map(id => {
        const config = configFor(id);
        const state = sampledLfos[id];
        return [`${id}.cv`, config.enabled ? waveAt(config.waveform, state.phase) * state.depth : 0];
      }),
    ]);
    if (sampledTime === startTime) {
      for (const id of lfoIds) sampledLfos[id].depth = configFor(id).depth;
    }
    while (sampledTime < time) {
      const step = Math.min(0.01, time - sampledTime);
      const values = valuesAt(sampledTime);
      const modulation = target => cvSources.reduce((sum, [sourceId]) =>
        sum + (hasPatchCable(cables, sourceId, target) ? values[sourceId] : 0), 0);
      for (const id of lfoIds) {
        const config = configFor(id);
        const state = sampledLfos[id];
        const rate = Math.max(0.05, Math.min(20, config.rate + 0.4 * 19.95 * modulation(`${id}.rate`)));
        state.depth = Math.max(0, Math.min(1, config.depth + 0.4 * modulation(`${id}.depth`)));
        state.phase = (state.phase + rate * step) % 1;
      }
      sampledTime += step;
    }
    return valuesAt(time);
  };
  const sampleControl = (target, base, min, max, time, current) => {
    if (!cables.some(cable => cable.to === target)) return base;
    const values = sampleSources(time, current);
    const modulation = cvSources.reduce((sum, [sourceId]) =>
      sum + (hasPatchCable(cables, sourceId, target) ? values[sourceId] : 0), 0);
    const value = Math.max(min, Math.min(max, base + modulation * (max - min) * 0.25));
    if (stopTime === null) Tone.getDraw().schedule(() => { cvSampled[target] = value; }, time);
    return value;
  };
  const triggerEnvelopes = (time, duration, velocity, current) => {
    for (const parameter of ["attack", "decay", "sustain", "release"]) {
      const max = parameter === "sustain" ? 1 : 3;
      const min = parameter === "sustain" ? 0 : 0.01;
      envelope[parameter] = sampleControl(`env.${parameter}`, current[parameter], min, max, time, current);
      envelopeCv[parameter] = envelope[parameter];
      vcfEnvelope[parameter] = sampleControl(`vcfEnvelope.${parameter}`,
        current.synth.filterEnvelope[parameter], min, max, time, current);
    }
    envelope.triggerAttackRelease(duration, time, velocity);
    envelopeCv.triggerAttackRelease(duration, time, velocity);
    if (current.filter.enabled && current.synth.filterEnvelope.enabled) {
      vcfEnvelope.triggerAttackRelease(duration, time, velocity);
    }
    if (current.filter.enabled && current.acid.enabled) {
      acidEnvelope.decay = sampleControl("acid.decay", current.acid.decay, 0.03, 2, time, current);
      acidEnvelope.triggerAttack(time, velocity);
    }
  };
  const clockLoop = keep(new Tone.Loop(time => {
    const current = graph.settings;
    if (current.bpm === 0) return;
    if (cables.some(cable => cable.to === "tempo.bpm")) {
      const bpm = sampleControl("tempo.bpm", current.bpm, 1, 300, time, current);
      transport.bpm.setValueAtTime(bpm, time);
    }
    if (hasPatchCable(cables, "tempo.clock", "env.gate")) {
      triggerEnvelopes(time, 15 / transport.bpm.getValueAtTime(time) * 0.5, 1, current);
    }
  }, "16n"));
  clockLoop.start(0);
  let index = 0;
  let drumIndex = 0;
  let sequencerGateEnd = -Infinity;
  const loop = keep(new Tone.Loop(time => {
    const current = graph.settings;
    if (current.bpm === 0) return;
    const sequenceIndex = index % sequence.notes.length;
    const drumMasterGate = graph.drumsEnabled &&
      Object.values(current.drums).some(steps => steps[drumIndex % 16]);
    const bassGateInput = !cables.some(cable => cable.to === "seq.gate.in") ||
      hasPatchCable(cables, "tempo.clock", "seq.gate.in") ||
      (hasPatchCable(cables, "drums.gate", "seq.gate.in") && drumMasterGate);
    if (!graph.bassEnabled || !bassGateInput) { index++; return; }
    const note = current.sequencer.steps[sequenceIndex].enabled
      ? sequencerNote(current.sequencer.steps[sequenceIndex], sequenceIndex)
      : { ...sequence.notes[sequenceIndex], enabled: false };
    if (!note || note.enabled === false) {
      index++;
      return;
    }
    const interval = 30 / transport.bpm.getValueAtTime(time);
    const gateDuration = hasPatchCable(cables, "tempo.clock", "seq.gate.in") ? interval * 0.25 :
      hasPatchCable(cables, "drums.gate", "seq.gate.in") ? interval * 0.4 : interval * 0.8;
    sequencerGateEnd = time + gateDuration;
    const accented = note.accent ?? index % 4 === 0;
    const accentAmount = current.acid.enabled
      ? sampleControl("acid.accent", current.acid.accent, 0, 1, time, current) : 0.35;
    const velocity = Math.min(1, 0.65 * Math.max(0.12, note.strength) *
      (accented ? 1 + accentAmount : 1));
    const pitchConnected = hasPatchCable(current.patchbay.cables, "seq.pitch", "vco.pitch");
    const glideTime = note.slide ? (current.acid.enabled
      ? sampleControl("acid.slide", current.acid.slide, 0, 0.3, time, current) : interval * 0.5)
      : sampleControl("vco.portamento", current.synth.portamento, 0, 0.5, time, current);
    if (bassSynth) {
      const previousFrequency = bassSynth.frequency.getValueAtTime(time);
      bassSynth.triggerAttackRelease(note.frequency, gateDuration, time, velocity);
      if ((note.slide || glideTime > 0) && index > 0) {
        bassSynth.frequency.cancelScheduledValues(time);
        bassSynth.frequency.setValueAtTime(previousFrequency, time);
        bassSynth.frequency.linearRampToValueAtTime(note.frequency, time + Math.min(glideTime, gateDuration));
      }
    }
    if (pitchConnected) {
      const frequency = note.frequency * vcoPitchRatio(current);
      graph.currentNoteFrequency = note.frequency;
      const previousFrequency = oscillator.frequency.getValueAtTime(time);
      oscillator.frequency.cancelScheduledValues(time);
      if ((note.slide || glideTime > 0) && index > 0) {
        const slideTime = Math.min(glideTime, gateDuration);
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
      triggerEnvelopes(time, gateDuration, velocity, current);
    }
    if (onNote) {
      const generation = graph.bassStepGeneration;
      Tone.getDraw().schedule(() => {
        if (generation === graph.bassStepGeneration && graph.bassEnabled &&
            graph.settings.bpm > 0 && !graph.settings.muted &&
            graph.outputLevel.gain.value > 0) onNote(note);
      }, time);
    }
    index++;
  }, "8n"));
  loop.start(0);
  const drumLoop = keep(new Tone.Loop(time => {
    const current = graph.settings;
    if (current.bpm === 0) return;
    const step = drumIndex++ % 16;
    if (!graph.drumsEnabled) return;
    if (onDrumStep) {
      const generation = graph.drumStepGeneration;
      Tone.getDraw().schedule(() => {
        if (generation === graph.drumStepGeneration && graph.drumsEnabled && graph.settings.bpm > 0) onDrumStep(step);
      }, time);
    }
    const drumGateInput = !cables.some(cable => cable.to === "drums.gate.in") ||
      hasPatchCable(cables, "tempo.clock", "drums.gate.in") ||
      (graph.bassEnabled && time < sequencerGateEnd &&
        hasPatchCable(cables, "seq.gate", "drums.gate.in"));
    if (!drumGateInput) return;
    const accentInput = hasPatchCable(cables, "tempo.clock", "drums.accent.in") ||
      (graph.bassEnabled && time < sequencerGateEnd &&
        hasPatchCable(cables, "seq.gate", "drums.accent.in")) ||
      (Object.values(current.drums).some(steps => steps[step]) &&
        hasPatchCable(cables, "drums.gate", "drums.accent.in")) ||
      Object.keys(drums).some(name => current.drums[name][step] &&
        hasPatchCable(cables, `drums.${name}.gate`, "drums.accent.in"));
    const accented = current.drumAccents[step] || accentInput;
    const velocity = accented ? current.drumAccentVolume / 2 : 0.5;
    if (accented && hasPatchCable(cables, "drums.accent.out", "env.gate")) {
      triggerEnvelopes(time, 15 / transport.bpm.getValueAtTime(time) * 0.8, 1, current);
    }
    if (Object.values(current.drums).some(steps => steps[step]) &&
        hasPatchCable(cables, "drums.gate", "env.gate")) {
      triggerEnvelopes(time, 15 / transport.bpm.getValueAtTime(time) * 0.8, 1, current);
    }
    for (const [name, drum] of Object.entries(drums)) {
      if (!current.drums[name][step]) continue;
      if (name === "kick") drum.triggerAttackRelease("C1", 0.05, time, velocity);
      else drum.triggerAttackRelease(0.03, time, velocity);
      if (hasPatchCable(cables, `drums.${name}.gate`, "env.gate")) {
        triggerEnvelopes(time, 15 / transport.bpm.getValueAtTime(time) * 0.8, 1, current);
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
    graph.drumStepGeneration++;
    const time = Tone.now();
    graph.envelope.cancel(time);
    graph.envelope.triggerRelease(time);
    graph.envelopeCv.cancel(time);
    graph.envelopeCv.triggerRelease(time);
  }
  graph.settings = settings;
  if (graph.bassSynth) {
    graph.bassSynth.oscillator.type = settings.waveform;
    for (const parameter of ["attack", "decay", "sustain", "release"]) {
      graph.bassSynth.envelope[parameter] = settings[parameter];
    }
  }
  for (const [index, channel] of graph.mixerChannels.entries()) {
    if (!channel) continue;
    const values = settings.mixer.channels[index];
    channel.input.gain.value = values.gain;
    channel.fader.gain.value = values.level;
    channel.pan.pan.value = values.pan;
  }
  graph.mixerGain.gain.value = settings.mixer.gain;
  graph.mixer.gain.value = settings.mixer.level;
  graph.mixerPan.pan.value = settings.mixer.pan;
  for (const [id, node] of Object.entries(graph.extraVcas)) node.gain.value = settings.modules[id].level;
  graph.vcaMixerChannels.forEach((node, index) => { node.gain.value = settings.modules.vcaMixer.levels[index]; });
  for (const [name, output] of Object.entries(graph.drumOutputs)) {
    output.gain.value = settings.drumLevels[name] * 0.15;
  }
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
  if (graph.distortionAmount) graph.distortionAmount.value = settings.fx.distortion.amount;
  for (const { sourceId, targetId, gain, amount } of graph.effectCvGains) {
    const tuning = /^(vco2?)\.(octave|semitone|fine)$/.exec(targetId);
    const tuningValue = tuning && (tuning[1] === "vco" ? settings.synth.vco : settings.modules.vco2)[tuning[2]];
    const tuningRange = tuning && ({ octave: 3, semitone: 12, fine: 100 })[tuning[2]];
    const base = tuning ? Math.max(0, Math.min(tuningRange - tuningValue, tuningValue + tuningRange,
      tuning[2] === "octave" ? 1 : tuning[2] === "semitone" ? 3 : 100))
      : targetId.startsWith("eq.") ? 10 ** (settings.eq[targetId.slice(3)] / 20)
      : targetId === "vcf.resonance" ? settings.filter.q
      : targetId === "output.level" ? (settings.muted ? 0 : settings.master * 0.65)
      : targetId === "vcf.cutoff" ? Math.min(1, (settings.filter.cutoff - 40) / 4000,
        (18000 - settings.filter.cutoff) / 4000) : 1;
    gain.gain.value = amount * base;
  }
  graph.distortion.wet.value = settings.fx.distortion.enabled ? settings.fx.distortion.mix : 0;
  graph.chorusRate.value = settings.fx.chorus.rate;
  if (graph.chorus) graph.chorus.depth = settings.fx.chorus.depth;
  if (graph.chorusDepthGain) graph.chorusDepthGain.value = settings.fx.chorus.depth * 0.0035;
  graph.chorusWet.value = settings.fx.chorus.enabled ? settings.fx.chorus.mix : 0;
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
  graph.lfoDepths.lfo.gain.value = settings.synth.lfo.depth;
  for (const id of ["lfo2", "lfo3"]) {
    graph.extraLfos[id].frequency.value = settings.modules[id].rate;
    graph.extraLfos[id].type = settings.modules[id].waveform;
    graph.extraLfos[id].amplitude.value = settings.modules[id].enabled ? 1 : 0;
    graph.lfoDepths[id].gain.value = settings.modules[id].depth;
  }
  graph.lfoFilterGain.gain.value = Math.min(5000,
    settings.filter.cutoff - 40, 18000 - settings.filter.cutoff);
  graph.lfoPitchGain.gain.value = 1200;
  graph.lfoVcaGain.gain.value = 0.35;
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
  graph.noiseGain.gain.value = hasVcoSource(settings) ? settings.synth.noiseLevel * 0.1 : 0;
  for (const source of graph.moleculeSources) {
    source.gain.gain.value = source.base;
    source.oscillator.type = settings.waveform;
    if (settings.waveform === "pulse") source.oscillator.width.value = settings.synth.pulseWidth * 2 - 1;
  }
  for (const { panner, layer } of graph.moleculePanners) {
    panner.pan.value = settings.layers[layer].pan;
    graph.moleculeLevels[layer].gain.value = layerGain(settings, layer);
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
  graph.acidEnvelope.decay = settings.acid.decay;
  graph.acidGain.gain.value = settings.acid.enabled && settings.filter.enabled
    ? settings.acid.amount * (18000 - settings.filter.cutoff) : 0;
  graph.vcfEnvelope.attack = settings.synth.filterEnvelope.attack;
  graph.vcfEnvelope.decay = settings.synth.filterEnvelope.decay;
  graph.vcfEnvelope.sustain = settings.synth.filterEnvelope.sustain;
  graph.vcfEnvelope.release = settings.synth.filterEnvelope.release;
  graph.vcfEnvelopeGain.gain.value = settings.synth.filterEnvelope.enabled && settings.filter.enabled
    ? settings.synth.filterEnvelope.amount * (18000 - settings.filter.cutoff) : 0;
  for (const route of graph.boundedCv) {
    const active = !route.enabled || route.enabled(settings);
    const value = active ? route.value(settings) : 0;
    route.target.value = 0;
    route.base.value = (value - route.min) / (route.max - route.min) / 2 - 0.25;
    for (const { sourceId, gain } of route.gains) {
      gain.gain.value = active ? 0.2 : 0;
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

  mixerLevels() {
    if (!this.graph?.modular) return null;
    const level = meter => meter ? Math.max(...meter.getValue()) : 0;
    return { channels: this.graph.mixerChannels.map(channel => level(channel?.meter)),
      master: level(this.graph.mixerMasterMeter) };
  }

  cvValues() {
    if (!this.graph?.modular) return {};
    const graph = this.graph;
    const values = { ...graph.cvSampled };
    for (const [id, monitor] of graph.cvMonitors) {
      const waveform = monitor.analyser.getValue();
      values[id] = monitor.convert(waveform[waveform.length - 1] * monitor.scale, graph.settings);
    }
    return values;
  }

  async play(counts, spectrum, settings, onNote = null, options = {}) {
    const generation = this.generation;
    await Tone.start();
    if (generation !== this.generation) return;
    const modular = settings.mode === "modular";
    const plan = modular && !hasMoleculeSource(settings)
      ? { atoms: [], peaks: [], background: [] } : voicePlan(counts, spectrum);
    const sequence = settings.mode === "melody" ? melodySequence(counts, spectrum, settings, options.molecules) :
      settings.mode === "sequencer" || modular ? sequencerSequence(settings.sequencer) : null;
    if (modular && options.musicEnabled !== false) {
      const patchError = modularPatchError(settings);
      if (patchError) throw new Error(patchError);
    }
    const drumsActive = modular && activeDrums(settings);
    if (options.musicEnabled !== false && sequence && !sequence.notes.some(note => note.enabled !== false) && !drumsActive) {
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
      (bassSourceAudible(settings) || (hasVcoSource(settings) && vcoSourceAudible(settings)) ||
        (hasMoleculeSource(settings) && moleculeSourceAudible(plan, settings)));
    if (options.musicEnabled !== false && !audibleVoices && !audibleSequence && !audibleModular && !drumsActive) {
      throw new Error("No audio voices enabled. Select atoms or a valid IR spectrum.");
    }
    this.stop();
    const currentGeneration = this.generation;
    const onCurrentNote = note => { if (currentGeneration === this.generation) onNote?.(note); };
    const onDrumStep = step => { if (currentGeneration === this.generation) options.onDrumStep?.(step); };
    this.graph = modular
      ? createModularGraph(plan, settings, Tone.now() + 0.03, null, sequence, onCurrentNote, { ...options, onDrumStep })
      : createGraph(plan, settings, Tone.now() + 0.03, null, sequence, onCurrentNote);
  }

  update(settings) {
    if (this.graph) applySettings(this.graph, settings);
    if (this.previewGraph) applySettings(this.previewGraph, settings);
  }

  setMusicEnabled(enabled) {
    if (!this.graph?.modular) throw new Error("Independent playback requires a modular graph.");
    this.graph.musicEnabled = enabled;
    for (const gate of this.graph.musicGates) gate.gain.rampTo(enabled ? 1 : 0, 0.01);
  }

  setBassEnabled(enabled) {
    if (!this.graph?.modular) throw new Error("Independent playback requires a modular graph.");
    if (this.graph.bassEnabled !== enabled) this.graph.bassStepGeneration++;
    this.graph.bassEnabled = enabled;
    this.graph.bassGate.gain.rampTo(enabled ? 1 : 0, 0.01);
  }

  setDrumsEnabled(enabled) {
    if (!this.graph?.modular) throw new Error("Independent playback requires a modular graph.");
    if (this.graph.drumsEnabled !== enabled) this.graph.drumStepGeneration++;
    this.graph.drumsEnabled = enabled;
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

  async exportWav(counts, spectrum, settings, molecules = [counts]) {
    const modular = settings.mode === "modular";
    const plan = modular && !hasMoleculeSource(settings)
      ? { atoms: [], peaks: [], background: [] } : voicePlan(counts, spectrum);
    const sequence = settings.mode === "melody" ? melodySequence(counts, spectrum, settings, molecules) :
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
      (bassSourceAudible(settings) || (hasVcoSource(settings) && vcoSourceAudible(settings)) ||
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
