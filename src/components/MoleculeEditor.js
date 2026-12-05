export default function MoleculeEditor({ formula, counts, formulaError, onFormula, onChangeCount, onOpenElements }) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <section className="card molecule-editor">
    <div className="card-heading"><div><p className="eyebrow">KEMIJSKI SASTAV</p><h2>Uređivač molekule</h2></div>
      <span className="pill">{total} atoma</span></div>
    <label htmlFor="formula">Molekulska formula</label>
    <div className="formula-row">
      <input id="formula" value={formula} onChange={event => onFormula(event.target.value)} placeholder="npr. C3H6O ili Ca(OH)2" spellCheck="false" />
      <button onClick={onOpenElements}>+ Dodaj element</button>
    </div>
    {formulaError ? <p className="field-error" role="alert">{formulaError}</p> :
      <p className="hint">Podržani su indeksi i ugniježđene zagrade. Svaki atom je zaseban glas.</p>}
    <div className="atom-list">
      {Object.entries(counts).map(([symbol, count]) => <div className="atom-chip" key={symbol}>
        <span className="atom-symbol">{symbol}</span><strong>{count}</strong>
        <button aria-label={`Ukloni jedan ${symbol}`} onClick={() => onChangeCount(symbol, -1)}>−</button>
        <button aria-label={`Dodaj jedan ${symbol}`} onClick={() => onChangeCount(symbol, 1)}>+</button>
      </div>)}
      {!Object.keys(counts).length && <span className="muted">Nema odabranih atoma.</span>}
    </div>
  </section>;
}
