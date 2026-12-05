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
      <label>MASTER <input aria-label="Master Volume" type="range" min="0" max="1" step="0.01" value={audio.master}
        onChange={e => onAudio({ ...audio, master: Number(e.target.value) })} /></label>
    </div>
    <button className="export-button" onClick={onExport} disabled={busy}>↓ Izvezi WAV</button>
  </footer>;
}
