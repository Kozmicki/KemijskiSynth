// Editor centralizira ime i formulu te atomsku promjenu uz greške izračunate u roditelju.
export default function MoleculeEditor({ formula, moleculeName, counts, formulaError, onFormula, onName, onChangeCount, onOpenElements }) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <section className="card molecule-editor">
    <div className="card-heading"><div><p className="eyebrow">CHEMICAL COMPOSITION</p><h2>Molecule editor</h2></div>
      <span className="pill">{total} atoms</span></div>
    <label htmlFor="molecule-name">Molecule name</label>
    <input id="molecule-name" value={moleculeName} maxLength={200} onChange={event => onName(event.target.value)}
      placeholder="e.g. Water" />
    <label htmlFor="formula">Molecular formula</label>
    <div className="formula-row">
      <input id="formula" value={formula} onChange={event => onFormula(event.target.value)} placeholder="e.g. H2O, CO2 or Ca(OH)2" spellCheck="false" />
      <button onClick={onOpenElements}>+ Add element</button>
    </div>
    {formulaError ? <p className="field-error" role="alert">{formulaError}</p> :
      <p className="hint">Use commas to combine molecules. Subscripts and nested parentheses are supported; each atom is a separate voice.</p>}
    <div className="atom-list">
      {Object.entries(counts).map(([symbol, count]) => <div className="atom-chip" key={symbol}>
        <span className="atom-symbol">{symbol}</span><strong>{count}</strong>
        <button aria-label={`Remove one ${symbol}`} onClick={() => onChangeCount(symbol, -1)}>−</button>
        <button aria-label={`Add one ${symbol}`} onClick={() => onChangeCount(symbol, 1)}>+</button>
      </div>)}
      {!Object.keys(counts).length && <span className="muted">No atoms selected.</span>}
    </div>
  </section>;
}
