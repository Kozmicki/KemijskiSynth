const layerTitles = { atoms: ["Atomski sloj", "ELEMENTI"], peaks: ["IR vrhovi", "DETALJI SPEKTRA"], background: ["Pozadinski IR", "36 PODRUČJA"] };

function Slider({ label, value, min, max, step = 0.01, unit = "", onChange }) {
  return <label className="slider-control"><span>{label}<b>{Number(value).toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2)}{unit}</b></span>
    <input type="range" min={min} max={max} step={step} value={value}
      onChange={event => onChange(Number(event.target.value))} /></label>;
}

export default function Synthesizer({ audio, onAudio, spectrum, counts, currentNote }) {
  const set = (key, value) => onAudio({ ...audio, [key]: value });
  const setLayer = (name, key, value) => onAudio({ ...audio,
    layers: { ...audio.layers, [name]: { ...audio.layers[name], [key]: value } } });
  const setFilter = (key, value) => onAudio({ ...audio, filter: { ...audio.filter, [key]: value } });
  const setAcid = (key, value) => onAudio({ ...audio, acid: { ...audio.acid, [key]: value } });
  const setFx = (name, key, value) => onAudio({ ...audio,
    fx: { ...audio.fx, [name]: { ...audio.fx[name], [key]: value } } });
  const sizes = {
    atoms: Object.values(counts).reduce((sum, count) => sum + count, 0),
    peaks: spectrum?.peaks?.length || 0,
    background: spectrum?.background?.length || 0,
  };
  const acidSource = spectrum?.peaks?.length ? "peaks" : "atoms";
  return <>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">NAČIN SVIRANJA</p><h2>Spektar ili melodija</h2></div>
        <select aria-label="Način sviranja" value={audio.mode} onChange={e => set("mode", e.target.value)}>
          <option value="spectrum">Vjerno spektru · istodobno</option>
          <option value="melody">Melodija · ponavljanje</option>
        </select></div>
      <p className="hint">Melodija koristi IR vrhove ako su uključeni, dostupni i čujni prema Solo postavkama; inače svira atome. Tonovi se preslikavaju u C-mol ljestvicu. Drugi uključeni slojevi sviraju istodobno.</p>
      <div className="melody-note" role="status">{currentNote
        ? currentNote.kind === "atom"
          ? `Svira ${currentNote.symbol} · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
          : `Svira IR vrh ${currentNote.wavenumber.toFixed(1)} cm⁻¹ · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
        : "Trenutačni ton: —"}</div>
      <p className="hint">Za promjenu izvora melodije zaustavite reprodukciju i ponovno pritisnite Play. IR vrh nije moguće pouzdano pripisati pojedinom atomu.</p>
    </section>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">MIX ENGINE</p><h2>Zvučni slojevi</h2></div>
        <span className="pill">Neovisni glasovi</span></div>
      <div className="layer-grid">{Object.entries(layerTitles).map(([name, [title, subtitle]]) => {
        const layer = audio.layers[name];
        return <div className="layer-card" key={name}>
          <div className="layer-top"><div><small>{subtitle}</small><h3>{title}</h3></div><b className="count-badge">{sizes[name]}</b></div>
          <div className="inline-controls">
            <label><input type="checkbox" checked={layer.enabled} onChange={e => setLayer(name, "enabled", e.target.checked)} /> Uključen</label>
            <label><input type="checkbox" checked={layer.solo} onChange={e => setLayer(name, "solo", e.target.checked)} /> Solo</label>
          </div>
          <Slider label="Glasnoća" value={layer.volume} min={0} max={1} onChange={v => setLayer(name, "volume", v)} />
          <Slider label="Panorama" value={layer.pan} min={-1} max={1} onChange={v => setLayer(name, "pan", v)} />
        </div>;
      })}</div>
    </section>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">OBLIK I OMOTNICA</p><h2>Synthesizer</h2></div>
        <select aria-label="Valni oblik" value={audio.waveform} onChange={e => set("waveform", e.target.value)}>
          <option value="sine">Sine</option><option value="triangle">Triangle</option>
          <option value="square">Square</option><option value="sawtooth">Sawtooth</option>
        </select></div>
      <div className="slider-grid">
        <Slider label="Attack" value={audio.attack} min={0.01} max={3} unit=" s" onChange={v => set("attack", v)} />
        <Slider label="Decay" value={audio.decay} min={0.01} max={3} unit=" s" onChange={v => set("decay", v)} />
        <Slider label="Sustain" value={audio.sustain} min={0} max={1} onChange={v => set("sustain", v)} />
        <Slider label="Release" value={audio.release} min={0.01} max={3} unit=" s" onChange={v => set("release", v)} />
      </div>
      <p className="hint">Omotnica se aktivira pri pokretanju sloja. STOP i pauza brzo gase sve glasove; release se koristi pri WAV izvozu.</p>
    </section>
    <section className="card">
      <div className="card-heading"><div><p className="eyebrow">OBRADA ZVUKA</p><h2>Filter i efekti</h2></div>
        <span className="pill">Svi slojevi</span></div>
      <div className="acid-controls">
        <div className="card-heading"><label className="toggle-title"><input type="checkbox" checked={audio.acid.enabled}
          onChange={e => setAcid("enabled", e.target.checked)} /> Acid omotnica filtera</label>
          <button onClick={() => onAudio({ ...audio, mode: "melody", waveform: "sawtooth",
            attack: 0.01, decay: 0.15, sustain: 0.35, release: 0.08,
            layers: Object.fromEntries(Object.entries(audio.layers).map(([name, layer]) =>
              [name, { ...layer, enabled: name === acidSource ? true : layer.enabled, solo: name === acidSource }])),
            filter: { enabled: true, type: "lowpass", cutoff: 600, q: 12 },
            acid: { enabled: true, amount: 0.55, decay: 0.18, accent: 0.45, slide: 0.06 },
            fx: { ...audio.fx, distortion: { enabled: true, amount: 0.35, mix: 0.25 } } })}>Acid preset</button></div>
        <div className="slider-grid">
          <Slider label="Envelope amount" value={audio.acid.amount} min={0} max={1} onChange={v => setAcid("amount", v)} />
          <Slider label="Filter decay" value={audio.acid.decay} min={0.03} max={2} unit=" s" onChange={v => setAcid("decay", v)} />
          <Slider label="Accent" value={audio.acid.accent} min={0} max={1} onChange={v => setAcid("accent", v)} />
          <Slider label="Slide" value={audio.acid.slide} min={0} max={0.3} unit=" s" onChange={v => setAcid("slide", v)} />
        </div>
        <p className="hint">Omotnica, accent i slide pokreću se sa svakim tonom melodije; uključite filter. Acid preset postavlja rezonantni low-pass, pilu i distortion.</p>
      </div>
      <div className="fx-grid">
        <div className="fx-card">
          <label className="toggle-title"><input type="checkbox" checked={audio.filter.enabled} onChange={e => setFilter("enabled", e.target.checked)} /> Filter</label>
          <select aria-label="Vrsta filtera" value={audio.filter.type} onChange={e => setFilter("type", e.target.value)}>
            <option value="lowpass">Low-pass</option><option value="highpass">High-pass</option>
            <option value="bandpass">Band-pass</option><option value="notch">Notch</option>
          </select>
          <Slider label="Cutoff" value={audio.filter.cutoff} min={40} max={18000} step={10} unit=" Hz" onChange={v => setFilter("cutoff", v)} />
          <Slider label="Rezonancija" value={audio.filter.q} min={0.1} max={20} step={0.1} onChange={v => setFilter("q", v)} />
        </div>
        {["distortion", "chorus", "phaser", "delay", "reverb", "gate"].map(name => {
          const fx = audio.fx[name];
          const labels = { distortion: "Distortion", chorus: "Chorus", phaser: "Phaser", delay: "Delay", reverb: "Reverb", gate: "Trance gate" };
          return <div className="fx-card" key={name}>
            <label className="toggle-title"><input type="checkbox" checked={fx.enabled} onChange={e => setFx(name, "enabled", e.target.checked)} /> {labels[name]}</label>
            {name === "distortion" && <Slider label="Drive" value={fx.amount} min={0} max={1} onChange={v => setFx(name, "amount", v)} />}
            {(name === "chorus" || name === "phaser") && <Slider label="Rate" value={fx.rate} min={0.1} max={8} step={0.1} unit=" Hz" onChange={v => setFx(name, "rate", v)} />}
            {name === "chorus" && <Slider label="Depth" value={fx.depth} min={0} max={1} onChange={v => setFx(name, "depth", v)} />}
            {name === "delay" && <>
              <label className="inline-controls"><input type="checkbox" checked={fx.sync} onChange={e => setFx(name, "sync", e.target.checked)} /> Sinkronizacija s BPM (1/8)</label>
              <Slider label="Vrijeme" value={fx.time} min={0.05} max={1.5} unit=" s" onChange={v => setFx(name, "time", v)} />
              <Slider label="Feedback" value={fx.feedback} min={0} max={0.85} onChange={v => setFx(name, "feedback", v)} />
            </>}
            {name === "reverb" && <Slider label="Prostor" value={fx.room} min={0} max={0.95} onChange={v => setFx(name, "room", v)} />}
            {name === "gate" && <>
              <Slider label="Dubina" value={fx.depth} min={0} max={1} onChange={v => setFx(name, "depth", v)} />
              <label>Ritam <select value={fx.division} onChange={e => setFx(name, "division", Number(e.target.value))}>
                <option value={1}>1/4</option><option value={2}>1/8</option><option value={4}>1/16</option></select></label>
            </>}
            {"mix" in fx && <Slider label="Mix" value={fx.mix} min={0} max={1} onChange={v => setFx(name, "mix", v)} />}
          </div>;
        })}
      </div>
      <div className="tempo-control"><Slider label="Tempo melodije i efekata" value={audio.bpm} min={0} max={300} step={1} unit=" BPM" onChange={v => set("bpm", v)} /></div>
      <p className="hint">0 BPM zaustavlja korake melodije; povećajte BPM za nastavak.</p>
      <p className="hint">Promjene djeluju uživo i uključene su u WAV izvoz. Gate je ritmička modulacija glasnoće.</p>
    </section>
  </>;
}
