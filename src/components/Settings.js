export default function Settings({ pythonPath, onChoosePython, onResetPython, audio, onAudio }) {
  return <section className="card settings-card">
    <p className="eyebrow">OKRUŽENJE</p><h2>Postavke aplikacije</h2>
    <h3>Python 3</h3>
    <p className="muted">Koristi se za lokalnu analizu JCAMP datoteka. Odaberite izvršnu datoteku ako automatsko pronalaženje ne uspije.</p>
    <div className="settings-row"><code>{pythonPath || "Automatski (python3 / python)"}</code>
      <button onClick={onChoosePython}>Odaberi Python</button><button onClick={onResetPython}>Automatski</button></div>
    <h3>WAV izvoz</h3>
    <label className="settings-row">Trajanje istodobnih slojeva:
      <input type="number" min="1" max="60" step="1" value={audio.duration}
        onChange={event => {
          const value = Number(event.target.value);
          if (Number.isInteger(value) && value >= 1 && value <= 60) onAudio({ ...audio, duration: value });
        }} /> sekundi · 44.1 kHz / stereo / 16-bit
    </label>
    <p className="hint">Melodija se izvozi kao jedan cijeli krug; trajanje ovisi o broju tonova i BPM-u.</p>
    <h3>Podaci i ograničenja</h3>
    <p className="muted">Podaci o elementima: PubChem putem paketa periodic-table-data. Za elemente bez stabilnih izotopa masa je reprezentativna izotopska masa, ne standardna atomska težina.</p>
    <p className="muted">JCAMP podržava nekomprimirane XYDATA i PEAK TABLE podatke. SQZ/DIF/DUP nisu podržani i prijavljuju se kao pogreška. Znanstvena mjerenja se ne izmišljaju.</p>
  </section>;
}
