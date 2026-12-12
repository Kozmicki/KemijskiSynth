export function irFrequency(wavenumber) {
  if (!Number.isFinite(wavenumber) || wavenumber <= 0) throw new Error("Invalid wavenumber.");
  // Pretvara valni broj u auditorni ekvivalent pomakom oktava iz IR raspona.
  return 29979245800 * wavenumber / 2 ** 37;
}

export function irVoices(peaks = []) {
  return peaks.map(peak => ({ frequency: irFrequency(peak.wavenumber), strength: peak.strength }));
}
