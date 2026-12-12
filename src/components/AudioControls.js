import { useEffect, useRef } from "react";
import { initialAudioSettings } from "../audio/audioEngine.js";
import Knob from "./Knob.js";
import { useCvControl } from "./CvControls.js";

// Transport prikazuje reprodukciju, master/EQ kontrole i povratnu analizu izlaznog spektra.
export default function AudioControls({ state, busy, audio, onToggle, onAudio, onExport, getSpectrum }) {
  const master = useCvControl("output.level", audio.master);
  const canvas = useRef(null);
  const spectrum = useRef(getSpectrum);
  spectrum.current = getSpectrum;
  useEffect(() => {
    let frame;
    // Svaki kadar čita najnoviji getter spektra, bez uvrtanja audio podatka u React stanje.
    const draw = () => {
      const context = canvas.current?.getContext("2d");
      if (!context) return;
      const { width, height } = canvas.current;
      context.clearRect(0, 0, width, height);
      const values = spectrum.current();
      if (values) {
        context.fillStyle = "#63d8b7";
        const bars = 24;
        for (let i = 0; i < bars; i++) {
          const index = Math.floor((values.length - 1) * (i / (bars - 1)) ** 2);
          const level = Math.max(0, Math.min(1, (values[index] + 90) / 90));
          context.fillRect(i * width / bars, height * (1 - level), width / bars - 1, height * level);
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <footer className="transport">
    <div className="transport-status"><span className={`status-dot ${state === "playing" ? "playing" : ""}`} />
      <div><strong>{state === "playing" ? "PLAYING" : "READY"}</strong><small>Three audio layers</small></div>
    </div>
    <div className="transport-buttons">
      <button className="transport-play" onClick={onToggle} disabled={busy}>
        {state === "playing" ? "■" : "▶"} <span>{state === "playing" ? "Stop" : "Play"}</span>
      </button>
    </div>
    <div className="transport-volume">
      <button className={audio.muted ? "active-button" : ""} onClick={() => onAudio({ ...audio, muted: !audio.muted })}>
        {audio.muted ? "Unmute" : "Mute"}
      </button>
      <div className="master-control"><span>MASTER</span>
        <Knob cv="output.level" compact label="Master Volume" value={audio.master} defaultValue={initialAudioSettings.master}
          min={0} max={1} step={0.01} onChange={value => onAudio({ ...audio, master: value })} />
        <output>{Math.round(Math.max(0, Math.min(1, master.value)) * 100)}%</output>
      </div>
      <div className="transport-eq">
        {["high", "mid", "low"].map(band => <div className="transport-eq-band" key={band}>
          <span>{band.toUpperCase()}</span>
          <Knob cv={`eq.${band}`} compact label={`Master EQ ${band}`} value={audio.eq[band]} defaultValue={initialAudioSettings.eq[band]}
            min={-18} max={18} step={0.5}
            onChange={value => onAudio({ ...audio, eq: { ...audio.eq, [band]: value } })} />
        </div>)}
      </div>
      <canvas className="spectrum-analyzer" ref={canvas} width="96" height="36" role="img" aria-label="Output spectrum analyzer" />
    </div>
    <button className="export-button" onClick={onExport} disabled={busy}>↓ Export WAV</button>
  </footer>;
}
