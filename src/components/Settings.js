export default function Settings({ pythonPath, onChoosePython, onResetPython, audio, onAudio }) {
  return <section className="card settings-card">
    <p className="eyebrow">ENVIRONMENT</p><h2>Application settings</h2>
    <h3>Python 3</h3>
    <p className="muted">Used for local analysis of JCAMP files. Select an executable if automatic discovery fails.</p>
    <div className="settings-row"><code>{pythonPath || "Automatic (python3 / python)"}</code>
      <button onClick={onChoosePython}>Select Python</button><button onClick={onResetPython}>Automatic</button></div>
    <h3>WAV export</h3>
    <label className="settings-row">Simultaneous layer duration:
      <input type="number" min="1" max="60" step="1" value={audio.duration}
        onChange={event => {
          const value = Number(event.target.value);
          if (Number.isInteger(value) && value >= 1 && value <= 60) onAudio({ ...audio, duration: value });
        }} /> seconds · 44.1 kHz / stereo / 16-bit
    </label>
    <p className="hint">A melody is exported as one complete loop; its duration depends on the number of notes and BPM.</p>
    <h3>Data and limitations</h3>
    <p className="muted">Element data: PubChem via periodic-table-data. For elements without stable isotopes, the mass is a representative isotope mass, not a standard atomic weight.</p>
    <p className="muted">JCAMP supports uncompressed XYDATA and PEAK TABLE data. SQZ/DIF/DUP are unsupported and reported as errors. Scientific measurements are not invented.</p>
  </section>;
}
