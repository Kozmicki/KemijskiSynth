import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { patchPorts } from "../audio/patchbay.js";

const CvContext = createContext({ connected: new Set(), values: {} });
const cvInputs = new Set(patchPorts.filter(port => port.type === "cv" && port.direction === "input")
  .map(port => port.id));

// CV kontekst šalje konekcije i telemetriju kontrolama bez mijenjanja njihovog izvornog React statea.
export function CvControls({ audio, getValues, children }) {
  const [values, setValues] = useState({});
  // Samo ulazni CV priključci postojećih modularnih kabela zaključavaju kontrolu i pokreću mjerenje.
  const connected = useMemo(() => new Set(audio.mode === "modular"
    ? audio.patchbay.cables.map(cable => cable.to).filter(id => cvInputs.has(id)) : []),
  [audio.mode, audio.patchbay.cables]);

  useEffect(() => {
    const update = () => {
      const next = getValues();
      setValues(previous => {
        const keys = Object.keys(next);
        return keys.length === Object.keys(previous).length &&
          keys.every(key => next[key] === previous[key]) ? previous : next;
      });
    };
    update();
    if (!connected.size) return undefined;
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [connected, getValues]);

  return <CvContext.Provider value={{ connected, values }}>{children}</CvContext.Provider>;
}

export function useCvControl(id, value) {
  const { connected, values } = useContext(CvContext);
  const locked = Boolean(id && connected.has(id));
  const monitored = locked && Number.isFinite(values[id]);
  return { locked, monitored, value: monitored ? values[id] : value };
}
