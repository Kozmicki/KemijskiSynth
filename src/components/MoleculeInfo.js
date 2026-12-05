export default function MoleculeInfo({ spectrum, counts }) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <section className="card compact-card">
    <p className="eyebrow">AKTIVNI IZVOR</p>
    <h2>{spectrum?.library?.name || "Bez IR spektra"}</h2>
    <div className="stats">
      <div><small>FORMULA</small><strong>{spectrum?.library?.formula || spectrum?.formula || "—"}</strong></div>
      <div><small>ATOMI U PROJEKTU</small><strong>{total}</strong></div>
      <div><small>IR VRHOVI</small><strong>{spectrum?.peaks?.length ?? "—"}</strong></div>
    </div>
    <p className="hint">{spectrum ? `${spectrum.library.source}${spectrum.sourceReference ? ` · ${spectrum.sourceReference}` : ""}` : "Odaberite stvarni spektar u biblioteci."}</p>
    {spectrum?.library?.url && <p className="source-url">{spectrum.library.url}</p>}
  </section>;
}
