import { navigationItems } from "../navigation.js";

// Bočna traka pretvara zajednički popis ruta u navigaciju i ističe trenutačnu stranicu.
export default function Sidebar({ page, onSelect }) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-mark">C<span>·</span>M</div>
      <div><strong>Chem Music Studio live</strong></div>
    </div>
    <p className="nav-heading">WORKSPACE</p>
    <nav>{navigationItems.map(([id, icon, title]) =>
      <button key={id} className={`nav-item ${page === id ? "active" : ""}`}
        onClick={() => onSelect(id)} aria-current={page === id ? "page" : undefined}>
        <span className="nav-icon">{icon}</span>{title}
      </button>
    )}</nav>
    <div className="sidebar-bottom"><span className="status-dot" /> LOCAL AUDIO ENGINE
      <small>NIST Chemistry WebBook<br />Data stays on this device.</small>
    </div>
  </aside>;
}
