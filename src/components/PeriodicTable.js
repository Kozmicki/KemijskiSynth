import { actinides, elementsBySymbol, lanthanides, periods } from "../chemistry/elements.js";

// Periodni sustav mapira elemente u mrežu i ističe odabir i trenutačno zvučnu notu.
export default function PeriodicTable({ counts, selected, currentNote, onElement }) {
  function cell(symbol, key) {
    if (!symbol) return <span key={key} className="element-empty" />;
    const element = elementsBySymbol[symbol];
    return <button key={key} className={`element ${counts[symbol] ? "included" : ""} ${selected?.symbol === symbol ? "selected" : ""} ${currentNote?.kind === "atom" && currentNote.symbol === symbol ? "sounding" : ""}`}
      onClick={() => onElement(element)} title={`${element.name} · ${element.note} · ${element.frequency.toFixed(2)} Hz`}>
      <small>{element.number}</small><strong>{symbol}</strong><span>{element.note}</span>
    </button>;
  }
  return <section className="card">
    <div className="card-heading"><div><p className="eyebrow">118 ELEMENTS</p><h2>Periodic table</h2></div>
      <span className="pill">Click to add an atom and play its note</span></div>
    <div className="periodic-scroll"><div className="periodic-wrap">
      {periods.map((row, i) => <div className="periodic-row" key={i}>{row.map((symbol, j) => cell(symbol, `${i}-${j}`))}</div>)}
      <div className="periodic-extra"><span className="row-label">Ln</span>{lanthanides.map((symbol, i) => cell(symbol, `ln-${i}`))}</div>
      <div className="periodic-extra"><span className="row-label">An</span>{actinides.map((symbol, i) => cell(symbol, `an-${i}`))}</div>
    </div></div>
    {selected && <div className="element-detail">
      <div className="element-large">{selected.symbol}<small>{selected.number}</small></div>
      <div><h3>{selected.name}</h3><span>{selected.group} · atomic mass {selected.mass ?? "unavailable"}</span></div>
      <div className="detail-note"><strong>{selected.note}</strong><span>{selected.frequency.toFixed(2)} Hz</span></div>
    </div>}
    <p className="hint">Frequencies are mathematically assigned, not the physical sound of atoms. Notes above the device Nyquist limit cannot be faithfully reproduced.</p>
    {currentNote && <p className="melody-note" role="status">{currentNote.kind === "atom"
      ? `Playing ${currentNote.symbol} · ${currentNote.note} · ${currentNote.frequency.toFixed(1)} Hz`
      : `Playing IR peak ${currentNote.wavenumber.toFixed(1)} cm⁻¹ · ${currentNote.note}; not assigned to an individual atom.`}</p>}
  </section>;
}
