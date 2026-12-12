import { initialAudioSettings } from "../audio/audioEngine.js";
import Knob from "./Knob.js";

const layerTitles = {
  atoms: ["Atomic layer", "ELEMENTS"],
  peaks: ["IR peaks", "SPECTRUM DETAILS"],
  background: ["IR background", "36 BANDS"],
};

// Mix Engine upravlja atomskim, IR-vrhovima i pozadinskim slojem u obje vrste prikaza.
export default function MixEngine({ audio, onAudio, spectrum, counts, renderJack, moduleProps, renderHandle }) {
  const setLayer = (name, key, value) => onAudio({ ...audio,
    layers: { ...audio.layers, [name]: { ...audio.layers[name], [key]: value } } });
  const sizes = {
    atoms: Object.values(counts).reduce((sum, count) => sum + count, 0),
    peaks: spectrum?.peaks?.length || 0,
    background: spectrum?.background?.length || 0,
  };

  return <section className={renderHandle ? "patch-mix-engine" : "card"}>
    <div className="card-heading"><div><p className="eyebrow">MIX ENGINE</p><h2>Audio layers</h2></div>
      <span className="pill">Independent voices</span></div>
    <div className="layer-grid">{Object.entries(layerTitles).map(([name, [title, subtitle]]) => {
      const layer = audio.layers[name];
      return <div className="layer-card" key={name} {...(renderHandle ? moduleProps(name) : {})}>
        {renderHandle && renderHandle(name, title, subtitle)}
        <div className="layer-top">{!renderHandle && <div><small>{subtitle}</small><h3>{title}</h3></div>}<b className="count-badge">{sizes[name]}</b></div>
        <div className="inline-controls">
          <label><input type="checkbox" checked={layer.enabled} onChange={e => setLayer(name, "enabled", e.target.checked)} /> Enabled</label>
          <label><input type="checkbox" checked={layer.solo} onChange={e => setLayer(name, "solo", e.target.checked)} /> Solo</label>
        </div>
        <div className="knob-grid">
          <Knob cv={`molecule.${name}.volume`} label={`${title} volume`} value={layer.volume}
            defaultValue={initialAudioSettings.layers[name].volume} min={0} max={1} step={0.01}
            format={v => `${Math.round(v * 100)}%`} onChange={v => setLayer(name, "volume", v)} />
          <Knob cv={`molecule.${name}.pan`} label={`${title} pan`} value={layer.pan}
            defaultValue={initialAudioSettings.layers[name].pan} min={-1} max={1} step={0.01}
            format={v => v === 0 ? "Center" : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? "L" : "R"}`}
            onChange={v => setLayer(name, "pan", v)} />
        </div>
        {renderJack && <div className="rack-jacks">{renderJack(`molecule.${name}.out`)}
          {renderJack(`molecule.${name}.volume`)}{renderJack(`molecule.${name}.pan`)}</div>}
      </div>;
    })}</div>
  </section>;
}
