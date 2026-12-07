export default function Knob({ label, value, min, max, step = 0.01, unit = "", digits = 2,
  defaultValue = value, logarithmic = false, format, compact = false, onChange }) {
  const toPosition = number => logarithmic
    ? Math.log(number / min) / Math.log(max / min)
    : (number - min) / (max - min);
  const fromPosition = position => logarithmic
    ? min * (max / min) ** position
    : min + (max - min) * position;
  const position = Math.max(0, Math.min(1, toPosition(value)));
  const keyboardTarget = value + step <= max ? value + step : value - step;
  const inputStep = Math.max(1, Math.round(Math.abs(toPosition(keyboardTarget) - position) * 1000));
  const precision = `${step}`.split(".")[1]?.length || 0;
  const change = event => {
    const raw = fromPosition(Number(event.target.value) / 1000);
    onChange(Number((min + Math.round((raw - min) / step) * step).toFixed(precision)));
  };
  const reset = event => {
    event.preventDefault();
    onChange(defaultValue);
  };
  return <label className={`knob-control${compact ? " compact" : ""}`}>
    {!compact && <span>{label}</span>}
    <div className="knob-body" title="Double-click to reset to default"
      onDoubleClick={reset} style={{ "--knob-angle": `${-135 + position * 270}deg` }}>
      <input className="knob-input" aria-label={label} type="range" min="0" max="1000" step={inputStep}
        value={Math.round(position * 1000)} onChange={change} />
      <span className="knob-dial"><i /></span>
    </div>
    {!compact && <output>{format ? format(value) : `${Number(value).toFixed(digits)}${unit}`}</output>}
  </label>;
}
