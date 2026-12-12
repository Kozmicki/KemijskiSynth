import { useCvControl } from "./CvControls.js";

// Knob prevodi normalizirani položaj u ograničenu vrijednost i primjenjuje CV nadzor.
export default function Knob({ label, value, cv, min, max, step = 0.01, unit = "", digits = 2,
  defaultValue = value, logarithmic = false, format, compact = false, onChange }) {
  const control = useCvControl(cv, value);
  value = control.value;
  const boundedValue = Math.max(min, Math.min(max, value));
  const toPosition = number => logarithmic
    ? Math.log(number / min) / Math.log(max / min)
    : (number - min) / (max - min);
  const fromPosition = position => logarithmic
    ? min * (max / min) ** position
    : min + (max - min) * position;
  // HTML range koristi normalizirani položaj; ovdje se pretvara u linearnu ili logaritamsku vrijednost.
  const position = Math.max(0, Math.min(1, toPosition(boundedValue)));
  const keyboardTarget = boundedValue + step <= max ? boundedValue + step : boundedValue - step;
  const inputStep = Math.max(1, Math.round(Math.abs(toPosition(keyboardTarget) - position) * 1000));
  const precision = `${step}`.split(".")[1]?.length || 0;
  const change = event => {
    const raw = fromPosition(Number(event.target.value) / 1000);
    onChange(Number((min + Math.round((raw - min) / step) * step).toFixed(precision)));
  };
  const reset = event => {
    event.preventDefault();
    if (!control.locked) onChange(defaultValue);
  };
  return <label className={`knob-control${compact ? " compact" : ""}${control.locked ? " cv-locked" : ""}`}>
    {!compact && <span>{label}</span>}
    <div className="knob-body" title={control.locked
      ? (control.monitored ? "Controlled by CV" : "CV connected; start playback to monitor")
      : "Double-click to reset to default"}
      onDoubleClick={reset} style={{ "--knob-angle": `${-135 + position * 270}deg` }}>
      <input className="knob-input" aria-label={label} type="range" min="0" max="1000" step={inputStep}
        value={Math.round(position * 1000)} disabled={control.locked} onChange={change} />
      <span className="knob-dial"><i /></span>
    </div>
    {!compact && <output>{format ? format(value) : `${Number(value).toFixed(digits)}${unit}`}</output>}
  </label>;
}
