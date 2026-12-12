import { useEffect, useMemo, useRef, useState } from "react";

// Grafikon mapira IR točke u SVG i lokalno kontrolira zumiranje i pomicanje prikaza.
export default function SpectrumViewer({ spectrum, onLibrary }) {
  const [range, setRange] = useState(null);
  const drag = useRef(null);
  const points = spectrum?.points || [];
  const first = points[0]?.[0];
  const last = points.at(-1)?.[0];
  useEffect(() => { setRange(first !== undefined ? [first, last] : null); }, [spectrum, first, last]);
  const minY = useMemo(() => points.reduce((value, point) => Math.min(value, point[1]), Infinity), [points]);
  const maxY = useMemo(() => points.reduce((value, point) => Math.max(value, point[1]), -Infinity), [points]);
  if (!spectrum || !points.length || !range || first === last) {
    return <section className="card empty-state"><h2>IR spectrum</h2><p>Select a spectrum to display measured data and peaks.</p><button onClick={onLibrary}>Open library</button></section>;
  }
  const [minX, maxX] = range;
  const left = 62, top = 18, width = 720, height = 220;
  const yPad = Math.max((maxY - minY) * 0.06, 0.000001);
  const bottomY = minY - yPad, topY = maxY + yPad;
  const x = value => left + (value - minX) / (maxX - minX) * width;
  const y = value => top + (topY - value) / (topY - bottomY) * height;
  const visible = points.filter(point => point[0] >= minX && point[0] <= maxX);
  const path = visible.map((point, index) => `${index ? "L" : "M"}${x(point[0]).toFixed(2)},${y(point[1]).toFixed(2)}`).join(" ");
  function setClamped(start, end) {
    const span = Math.min(last - first, Math.max((last - first) / 100, end - start));
    const bounded = Math.min(last - span, Math.max(first, start));
    setRange([bounded, bounded + span]);
  }
  function zoom(factor) {
    const center = (minX + maxX) / 2;
    const span = (maxX - minX) * factor;
    setClamped(center - span / 2, center + span / 2);
  }
  return <section className="card spectrum-card">
    <div className="card-heading"><div><p className="eyebrow">IR ANALYSIS / JCAMP-DX</p><h2>{spectrum.library.name}</h2>
      <span className="muted">{spectrum.library.formula || spectrum.formula || "Formula not specified"} · {spectrum.title}</span></div>
      <div className="button-group"><button aria-label="Zoom out" onClick={() => zoom(1.7)}>−</button>
        <button aria-label="Zoom in" onClick={() => zoom(0.6)}>+</button>
        <button onClick={() => setRange([first, last])}>Reset</button></div>
    </div>
    <div className="graph-wrap">
      <svg viewBox="0 0 800 285" role="img" aria-label={`IR spectrum ${spectrum.library.name}`}
        onPointerDown={event => { drag.current = { clientX: event.clientX, range }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerUp={() => { drag.current = null; }}
        onPointerMove={event => {
          if (!drag.current) return;
          const dx = (event.clientX - drag.current.clientX) / event.currentTarget.clientWidth * (drag.current.range[1] - drag.current.range[0]) * 800 / width;
          setClamped(drag.current.range[0] - dx, drag.current.range[1] - dx);
        }}>
        {[0, 1, 2, 3, 4].map(i => <g key={i}>
          <line className="gridline" x1={left} x2={left + width} y1={top + height * i / 4} y2={top + height * i / 4} />
          <text className="axis-label" x={left - 8} y={top + height * i / 4 + 4} textAnchor="end">{(topY - (topY - bottomY) * i / 4).toPrecision(3)}</text>
          <text className="axis-label" x={left + width * i / 4} y={top + height + 20} textAnchor="middle">{(minX + (maxX - minX) * i / 4).toFixed(0)}</text>
        </g>)}
        {spectrum.section === "PEAK TABLE" ? visible.map((point, i) =>
          <line key={i} className="peak-stick" x1={x(point[0])} x2={x(point[0])} y1={y(point[1])} y2={y(bottomY)} />
        ) : <path className="spectrum-line" d={path} />}
        {spectrum.peaks.filter(peak => peak.wavenumber >= minX && peak.wavenumber <= maxX).map(peak =>
          <circle key={peak.wavenumber} className="peak-marker" cx={x(peak.wavenumber)} cy={y(peak.intensity)} r="3.5">
            <title>{peak.wavenumber.toFixed(1)} cm⁻¹ · {peak.intensity.toPrecision(4)}</title>
          </circle>)}
        <text className="axis-title" x={left + width / 2} y="280" textAnchor="middle">Wavenumber (cm⁻¹)</text>
      </svg>
    </div>
    <div className="graph-caption"><span>{spectrum.yLabel}</span><span>Pan: drag the graph · Zoom: + / −</span></div>
    {spectrum.warning && <p className="warning">{spectrum.warning}</p>}
    <div className="peak-list">{spectrum.peaks.map(peak => <span key={peak.wavenumber}>
      <b>{peak.wavenumber.toFixed(1)}</b> cm⁻¹ <small>· {peak.intensity.toPrecision(3)}</small>
    </span>)}</div>
  </section>;
}
