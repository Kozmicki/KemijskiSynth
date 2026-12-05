import { useState } from "react";

export default function Library({ items, selectedId, onSelect, onImport, busy }) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const filtered = items.filter(item => `${item.name} ${item.formula}`.toLocaleLowerCase().includes(search));
  return <section className="card">
    <div className="card-heading"><div><p className="eyebrow">STVARNI SPEKTRI</p><h2>Biblioteka spektara</h2></div>
      <button className="button-primary" onClick={onImport} disabled={busy}>+ Uvezi .jdx</button></div>
    <input aria-label="Pretraži spektre" placeholder="Pretraži naziv ili formulu..." value={query} onChange={e => setQuery(e.target.value)} />
    <div className="library-list">{filtered.map(item => <button key={item.id} className={`library-item ${selectedId === item.id ? "selected" : ""}`}
      onClick={() => onSelect(item.id)} disabled={busy}>
      <span className="library-symbol">⌁</span><span className="library-name"><strong>{item.name}</strong><small>{item.source}</small></span>
      <span className="library-formula">{item.formula || "—"}</span><span>→</span>
    </button>)}</div>
    {!filtered.length && <p className="muted">Nema rezultata.</p>}
  </section>;
}
