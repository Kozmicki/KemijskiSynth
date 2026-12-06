export default function Header({ title, status, error, fullscreen, onNew, onOpen, onSave, onToggleFullscreen }) {
  return <header className="topbar">
    <div><div className="eyebrow">KEMIJSKI SYNTH / STUDIO</div><h1>{title}</h1></div>
    <div className="header-actions">
      <button onClick={onNew}>Novi</button>
      <button onClick={onOpen}>Otvori</button>
      <button onClick={onSave} className="button-primary">Spremi projekt</button>
      <button onClick={onToggleFullscreen} aria-pressed={fullscreen}
        aria-label={`${fullscreen ? "Izađi iz punog zaslona" : "Puni zaslon"} (Ctrl+F)`}>
        {fullscreen ? "Prozor" : "Puni zaslon"}
      </button>
    </div>
    {(status || error) && <div className={`notice ${error ? "error" : ""}`} role={error ? "alert" : "status"}>{error || status}</div>}
  </header>;
}
