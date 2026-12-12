// Postavke obrađuju trajne preference i radnje nad audio/Python konfiguracijom putem callbackova.
export default function Settings({ pythonPath, onChoosePython, onResetPython, audio, onAudio, preferences, onPreferences }) {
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
    <h3>New projects and keyboard</h3>
    <label className="settings-row">Mode for new projects
      <select aria-label="Mode for new projects" value={preferences.newProjectMode}
        onChange={event => onPreferences({ ...preferences, newProjectMode: event.target.value })}>
        <option value="current">Keep current mode</option>
        <option value="spectrum">Simultaneous layers</option><option value="melody">Melody</option>
        <option value="sequencer">Bass sequencer</option><option value="modular">Eurorack modular</option>
      </select>
    </label>
    <label className="settings-row">Master volume keyboard step
      <select aria-label="Master volume keyboard step" value={preferences.masterStep}
        onChange={event => onPreferences({ ...preferences, masterStep: Number(event.target.value) })}>
        <option value={0.01}>1%</option><option value={0.05}>5%</option><option value={0.1}>10%</option>
      </select>
    </label>
    <p className="hint">Space: play/stop · + / −: master volume · Ctrl/Cmd+E: export · Ctrl/Cmd+Up/Down: navigation.
      Shortcuts for transport and volume do not interrupt editing fields or focused controls.</p>
    <p className="hint">New Eurorack projects start with randomized cables. Tempo CV is sampled on steps;
      WAV length uses the base BPM and may not match the modulated cycle.</p>
    <h3>Data and limitations</h3>
    <p className="muted">Element data: PubChem via periodic-table-data. For elements without stable isotopes, the mass is a representative isotope mass, not a standard atomic weight.</p>
    <p className="muted">JCAMP supports uncompressed XYDATA and PEAK TABLE data. SQZ/DIF/DUP are unsupported and reported as errors. Scientific measurements are not invented.</p>
  </section>;
}
