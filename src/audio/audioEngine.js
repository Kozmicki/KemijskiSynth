import * as Tone from "tone";
import { atomVoices } from "./atomSounds.js";
import { irVoices } from "./irSounds.js";
import { backgroundVoices } from "./backgroundSound.js";
import { melodyDuration, melodySequence } from "./melody.js";

export const initialAudioSettings = {
  master: 0.75, muted: false, waveform: "sine",
  attack: 0.05, decay: 0.2, sustain: 0.8, release: 0.3,
  duration: 8, bpm: 112, mode: "spectrum",
  acid: { enabled: false, amount: 0.65, decay: 0.2, accent: 0.35, slide: 0.04 },
  layers: {
    atoms: { enabled: true, solo: false, volume: 0.7, pan: 0 },
    peaks: { enabled: true, solo: false, volume: 0.7, pan: 0 },
    background: { enabled: true, solo: false, volume: 0.4, pan: 0 },
  },
  filter: { enabled: false, type: "lowpass", cutoff: 8000, q: 1 },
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
      throw new Error("Previše zvučnih glasova.");
    }
    if (settings.layers[layer].enabled && voices.some(voice =>
      !Number.isFinite(voice.frequency) || voice.frequency <= 0 ||
      voice.frequency >= sampleRate / 2 || !Number.isFinite(voice.strength) ||
      voice.strength < 0 || voice.strength > 1)) {
      throw new Error(
        `Sloj ${layer} sadrži frekvenciju izvan čujnog raspona audio uređaja ` +
        `(Nyquist: ${(sampleRate / 2).toFixed(0)} Hz). Isključite sloj ili promijenite sastav.`
      );
    }
  }
}

function layerGain(settings, name) {
  const layer = settings.layers[name];
  const anySolo = Object.values(settings.layers).some(item => item.solo && item.enabled);
  return layer.enabled && (!anySolo || layer.solo) ? layer.volume : 0;
}

function createGraph(plan, settings, startTime, stopTime = null, sequence = null, onNote = null) {
  const nodes = [];
  const keep = node => { nodes.push(node); return node; };
  const master = keep(new Tone.Gain(settings.muted ? 0 : settings.master * 0.65)).toDestination();
  const input = keep(new Tone.Gain());
  const filter = keep(new Tone.Filter({ type: settings.filter.type, frequency: settings.filter.cutoff, Q: settings.filter.q }));
  const dry = keep(new Tone.Gain(settings.filter.enabled ? 0 : 1));
  const filtered = keep(new Tone.Gain(settings.filter.enabled ? 1 : 0));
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
  dry.connect(distortion);
  filtered.connect(distortion);
  distortion.chain(chorus, phaser, delay, reverb, gate, master);
  const layers = {};
  const oscillators = [];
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
      const oscillator = keep(new Tone.Oscillator({ frequency: voice.frequency, type: settings.waveform }));
      const voiceGain = keep(new Tone.Gain(0.5 * voice.strength / total));
      oscillator.connect(voiceGain);
      voiceGain.connect(envelope);
      oscillator.start(startTime);
      if (stopTime !== null) oscillator.stop(stopTime);
      oscillators.push(oscillator);
    }
    envelope.triggerAttack(startTime);
    if (stopTime !== null) {
      const release = Math.min(settings.release, Math.max(0.01, stopTime * 0.4));
      envelope.release = release;
      envelope.triggerRelease(stopTime - release);
    }
    layers[name] = { envelope, pan, gain };
  }
  const graph = { nodes, master, input, filter, dry, filtered, distortion, chorus, phaser,
    delay, reverb, gate, layers, oscillators, plan, sequence, settings };
  if (sequence?.notes.length) {
    const melodyEnvelope = keep(new Tone.AmplitudeEnvelope({
      attack: settings.attack, decay: settings.decay, sustain: settings.sustain, release: settings.release,
    }));
    const oscillator = keep(new Tone.Oscillator({ frequency: sequence.notes[0].frequency, type: settings.waveform }));
    const gain = keep(new Tone.Gain(0.5));
    oscillator.chain(gain, melodyEnvelope, layers[sequence.layer].envelope);
    oscillator.start(startTime);
    if (stopTime !== null) oscillator.stop(stopTime);
    oscillators.push(oscillator);
    const transport = Tone.getTransport();
    transport.bpm.value = Math.max(1, settings.bpm);
    let index = 0;
    const loop = keep(new Tone.Loop(time => {
      const current = graph.settings;
      if (current.bpm === 0) return;
      const note = sequence.notes[index % sequence.notes.length];
      const accented = index % 4 === 0;
      const velocity = Math.min(1, 0.65 * Math.max(0.12, note.strength) *
        (current.acid.enabled && accented ? 1 + current.acid.accent : 1));
      const interval = 30 / current.bpm;
      const previousFrequency = oscillator.frequency.getValueAtTime(time);
      oscillator.frequency.cancelScheduledValues(time);
      if (current.acid.enabled && current.acid.slide > 0 && index > 0) {
        oscillator.frequency.setValueAtTime(previousFrequency, time);
        oscillator.frequency.linearRampToValueAtTime(note.frequency, time + Math.min(current.acid.slide, interval * 0.5));
      } else {
        oscillator.frequency.setValueAtTime(note.frequency, time);
      }
      melodyEnvelope.triggerAttackRelease(interval * 0.8, time, velocity);
      if (current.acid.enabled && current.filter.enabled) {
        const base = current.filter.cutoff;
        const top = Math.min(18000, base + (18000 - base) * current.acid.amount *
          (accented ? 1 : 0.65));
        filter.frequency.cancelScheduledValues(time);
        filter.frequency.setValueAtTime(Math.max(base, top), time);
        filter.frequency.exponentialRampToValueAtTime(base, time + current.acid.decay);
      }
      const indexForDraw = index % sequence.notes.length;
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

function applySettings(graph, settings) {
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
  graph.dry.gain.value = settings.filter.enabled ? 0 : 1;
  graph.filtered.gain.value = settings.filter.enabled ? 1 : 0;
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
  for (const oscillator of graph.oscillators) oscillator.type = settings.waveform;
}

function disposeGraph(graph) {
  for (const node of graph.nodes.reverse()) node.dispose();
}

export class AudioEngine {
  graph = null;
  previewGraph = null;
  generation = 0;
  previewGeneration = 0;

  async play(counts, spectrum, settings, onNote = null) {
    const generation = this.generation;
    await Tone.start();
    if (generation !== this.generation) return;
    const plan = voicePlan(counts, spectrum);
    const sequence = settings.mode === "melody" ? melodySequence(counts, spectrum, settings) : null;
    if (sequence && !sequence.notes.length) throw new Error("Za melodiju uključite IR vrhove ili atome.");
    validatePlan(sequence ? { ...plan, [sequence.layer]: [] } : plan, settings, Tone.getContext().sampleRate);
    if (!Object.values(plan).some((voices, index) =>
      voices.length && layerGain(settings, ["atoms", "peaks", "background"][index]) > 0)) {
      throw new Error("Nema uključenih zvučnih glasova. Odaberite atome ili valjani IR spektar.");
    }
    this.stop();
    const currentGeneration = this.generation;
    this.graph = createGraph(plan, settings, Tone.now() + 0.03, null, sequence,
      note => { if (currentGeneration === this.generation) onNote?.(note); });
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
      throw new Error(`${element.symbol}: ${element.frequency.toFixed(1)} Hz prelazi Nyquistovu granicu audio uređaja.`);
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
    const plan = voicePlan(counts, spectrum);
    const sequence = settings.mode === "melody" ? melodySequence(counts, spectrum, settings) : null;
    const duration = sequence ? melodyDuration(sequence, settings.bpm) : settings.duration;
    validatePlan(sequence ? { ...plan, [sequence.layer]: [] } : plan, settings, 44100);
    if (!Object.entries(plan).some(([name, voices]) => voices.length && layerGain(settings, name) > 0)) {
      throw new Error("Nema uključenih zvučnih glasova za izvoz.");
    }
    const originalContext = Tone.getContext();
    try {
      const buffer = await Tone.Offline(() => {
        createGraph(plan, settings, 0, duration, sequence);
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
