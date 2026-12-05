const items = [
  ["studio", "◈", "Studio"],
  ["elements", "▦", "Periodni sustav"],
  ["molecules", "⬡", "Molekule"],
  ["spectrum", "⌁", "IR spektri"],
  ["library", "▤", "Biblioteka"],
  ["settings", "⚙", "Postavke"],
];

export default function Sidebar({ page, onSelect }) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-mark">K<span>·</span>S</div>
      <div><strong>Kemijski</strong><small>SYNTHESIZER</small></div>
    </div>
    <p className="nav-heading">RADNI PROSTOR</p>
    <nav>{items.map(([id, icon, title]) =>
      <button key={id} className={`nav-item ${page === id ? "active" : ""}`}
        onClick={() => onSelect(id)} aria-current={page === id ? "page" : undefined}>
        <span className="nav-icon">{icon}</span>{title}
      </button>
    )}</nav>
    <div className="sidebar-bottom"><span className="status-dot" /> LOKALNI AUDIO ENGINE
      <small>NIST Chemistry WebBook<br />Podaci ostaju na uređaju.</small>
    </div>
  </aside>;
}
