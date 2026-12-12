// Sažetak prikazuje aktivni spektar i izračunate brojeve atomskih glasova formule.
export default function MoleculeInfo({ spectrum, counts }) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <section className="card compact-card">
    <p className="eyebrow">ACTIVE SOURCE</p>
    <h2>{spectrum?.library?.name || "No IR spectrum"}</h2>
    <div className="stats">
      <div><small>FORMULA</small><strong>{spectrum?.library?.formula || spectrum?.formula || "—"}</strong></div>
      <div><small>ATOMS IN PROJECT</small><strong>{total}</strong></div>
      <div><small>IR PEAKS</small><strong>{spectrum?.peaks?.length ?? "—"}</strong></div>
    </div>
    <p className="hint">{spectrum ? `${spectrum.library.source}${spectrum.sourceReference ? ` · ${spectrum.sourceReference}` : ""}` : "Select a measured spectrum in the library."}</p>
    {spectrum?.library?.url && <p className="source-url">{spectrum.library.url}</p>}
  </section>;
}
