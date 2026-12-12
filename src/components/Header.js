// Zaglavlje prikazuje naslov stranice, obavijest i globalne radnje nad projektom.
export default function Header({ title, status, error, fullscreen, onNew, onOpen, onSave, onToggleFullscreen }) {
  return <header className="topbar">
    <div><div className="eyebrow">CHEM MUSIC STUDIO / LIVE</div><h1>{title}</h1></div>
    <div className="header-actions">
      <button onClick={onNew}>New</button>
      <button onClick={onOpen}>Open</button>
      <button onClick={onSave} className="button-primary">Save project</button>
      <button onClick={onToggleFullscreen} aria-pressed={fullscreen}
        aria-label={`${fullscreen ? "Exit fullscreen" : "Fullscreen"} (Ctrl+F)`}>
        {fullscreen ? "Window" : "Fullscreen"}
      </button>
    </div>
    {(status || error) && <div className={`notice ${error ? "error" : ""}`} role={error ? "alert" : "status"}>{error || status}</div>}
  </header>;
}
