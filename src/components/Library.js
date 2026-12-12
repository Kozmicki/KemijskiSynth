import { useState } from "react";

// Biblioteka lokalno filtrira spektre i prosljeđuje odabir/uvoz roditeljskoj komponenti.
export default function Library({ items, selectedId, onSelect, onImport, busy }) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const filtered = items.filter(item => `${item.name} ${item.formula}`.toLocaleLowerCase().includes(search));
  return <section className="card">
    <div className="card-heading"><div><p className="eyebrow">MEASURED SPECTRA</p><h2>Spectrum library</h2></div>
      <button className="button-primary" onClick={onImport} disabled={busy}>+ Import .jdx</button></div>
    <input aria-label="Search spectra" placeholder="Search name or formula..." value={query} onChange={e => setQuery(e.target.value)} />
    <div className="library-list">{filtered.map(item => <button key={item.id} className={`library-item ${selectedId === item.id ? "selected" : ""}`}
      onClick={() => onSelect(item.id)} disabled={busy}>
      <span className="library-symbol">⌁</span><span className="library-name"><strong>{item.name}</strong><small>{item.source}</small></span>
      <span className="library-formula">{item.formula || "—"}</span><span>→</span>
    </button>)}</div>
    {!filtered.length && <p className="muted">No results.</p>}
  </section>;
}
