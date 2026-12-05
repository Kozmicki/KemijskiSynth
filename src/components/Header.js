export default function Header({ title, status, error, onNew, onOpen, onSave }) {
  return <header className="topbar">
    <div><div className="eyebrow">KEMIJSKI SYNTH / STUDIO</div><h1>{title}</h1></div>
    <div className="header-actions">
      <button onClick={onNew}>Novi</button>
      <button onClick={onOpen}>Otvori</button>
      <button onClick={onSave} className="button-primary">Spremi projekt</button>
    </div>
    {(status || error) && <div className={`notice ${error ? "error" : ""}`} role={error ? "alert" : "status"}>{error || status}</div>}
  </header>;
}
