import { useEffect, useRef } from "react";
import { mixerChannelCount } from "../audio/patchbay.js";
import Knob from "./Knob.js";

export default function Mixer({ audio, onAudio, renderJack, getLevels, moduleProps, renderHandle }) {
  const meters = useRef([]);
  useEffect(() => {
    let frame;
    let last = 0;
    const update = time => {
      if (time - last >= 100) {
        const levels = getLevels();
        const values = [...(levels?.channels || Array(mixerChannelCount).fill(0)), levels?.master || 0];
        values.forEach((value, index) => {
          const meter = meters.current[index];
          if (!meter) return;
          const normalized = Math.min(1, Math.max(0, value));
          meter.style.setProperty("--level", normalized);
          meter.setAttribute("aria-valuenow", normalized.toFixed(2));
        });
        last = time;
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [getLevels]);

  const setChannel = (index, key, value) => onAudio({ ...audio, mixer: { ...audio.mixer,
    channels: audio.mixer.channels.map((channel, i) => i === index ? { ...channel, [key]: value } : channel) } });
  const setMaster = (key, value) => onAudio({ ...audio, mixer: { ...audio.mixer, [key]: value } });
  const meter = (index, label) => <div className="mixer-meter" role="meter" aria-label={label}
    aria-valuemin="0" aria-valuemax="1" aria-valuenow="0" ref={element => { meters.current[index] = element; }}>
    <span />
  </div>;

  return <section className="card patch-module patch-module-mixer" {...moduleProps("mixer")}>
    {renderHandle("mixer", "8-channel mixer")}
    <div className="card-heading"><div><p className="eyebrow">AUDIO MIXING</p><h2>8-channel mixer</h2></div></div>
    <p className="hint">Patch audio to a channel input. Legacy mixer input routes sources to channels 1–8.</p>
    <div className="mixer-scroll"><div className="mixer-strips">
      {audio.mixer.channels.map((channel, index) => <div className="mixer-strip" key={index}>
        <strong>CH {index + 1}</strong>
        <Knob label={`Channel ${index + 1} gain`} value={channel.gain} defaultValue={1}
          min={0} max={2} step={0.01} onChange={value => setChannel(index, "gain", value)} />
        <Knob label={`Channel ${index + 1} pan`} value={channel.pan} defaultValue={0}
          min={-1} max={1} step={0.01} onChange={value => setChannel(index, "pan", value)} />
        <div className="mixer-fader-row">
          <input className="mixer-fader" type="range" min="0" max="1" step="0.01"
            aria-label={`Channel ${index + 1} level`} value={channel.level}
            onChange={event => setChannel(index, "level", Number(event.target.value))}
            onDoubleClick={() => setChannel(index, "level", 1)} />
          {meter(index, `Channel ${index + 1} signal level`)}
        </div>
        <output>{Math.round(channel.level * 100)}%</output>
        <div className="mixer-strip-jacks">{["in", "gain", "pan", "level"].map(port =>
          renderJack(`mixer.ch${index + 1}.${port}`))}</div>
      </div>)}
      <div className="mixer-strip mixer-master">
        <strong>MASTER</strong>
        <Knob label="Mixer master gain" value={audio.mixer.gain} defaultValue={1}
          min={0} max={2} step={0.01} onChange={value => setMaster("gain", value)} />
        <Knob label="Mixer master pan" value={audio.mixer.pan} defaultValue={0}
          min={-1} max={1} step={0.01} onChange={value => setMaster("pan", value)} />
        <Knob label="Mixer master level" value={audio.mixer.level} defaultValue={1}
          min={0} max={1} step={0.01} onChange={value => setMaster("level", value)} />
        {meter(mixerChannelCount, "Mixer master signal level")}
        <div className="mixer-strip-jacks">{["gain", "pan", "level"].map(port =>
          renderJack(`mixer.master.${port}`))}</div>
      </div>
    </div></div>
    <div className="rack-jacks">{renderJack("mixer.in")}{renderJack("mixer.out")}</div>
  </section>;
}
