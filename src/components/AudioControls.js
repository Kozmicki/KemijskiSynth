import { initialAudioSettings } from "../audio/audioEngine.js";
import Knob from "./Knob.js";

export default function AudioControls({ state, busy, audio, onPlay, onPause, onStop, onAudio, onExport }) {
  return <footer className="transport">
    <div className="transport-status"><span className={`status-dot ${state === "playing" ? "playing" : ""}`} />
      <div><strong>{state === "playing" ? "SVIRA" : state === "paused" ? "PAUZA" : "SPREMNO"}</strong><small>Trostruki audio sloj</small></div>
    </div>
    <div className="transport-buttons">
      <button className="transport-play" onClick={onPlay} disabled={busy || state === "playing"}>▶ <span>Play</span></button>
      <button onClick={onPause} disabled={state !== "playing"}>Ⅱ <span>Pauza</span></button>
      <button onClick={onStop}>■ <span>Stop</span></button>
    </div>
    <div className="transport-volume">
      <button className={audio.muted ? "active-button" : ""} onClick={() => onAudio({ ...audio, muted: !audio.muted })}>
        {audio.muted ? "Uključi zvuk" : "Mute"}
      </button>
      <div className="master-control"><span>MASTER</span>
        <Knob compact label="Master Volume" value={audio.master} defaultValue={initialAudioSettings.master}
          min={0} max={1} step={0.01} onChange={value => onAudio({ ...audio, master: value })} />
        <output>{Math.round(audio.master * 100)}%</output>
      </div>
    </div>
    <button className="export-button" onClick={onExport} disabled={busy}>↓ Izvezi WAV</button>
  </footer>;
}
