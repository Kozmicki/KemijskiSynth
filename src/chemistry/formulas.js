import { elementsBySymbol } from "./elements.js";

const MAX_FORMULA_ATOMS = 100000;

export function parseFormula(input) {
  const text = input.trim();
  if (!text) throw new Error("Unesite kemijsku formulu.");
  let position = 0;
  function multiplier() {
    const match = /^\d+/.exec(text.slice(position));
    if (!match) return 1;
    position += match[0].length;
    const value = Number(match[0]);
    if (!Number.isSafeInteger(value) || value < 1 || value > MAX_FORMULA_ATOMS) {
      throw new Error("Indeks mora biti pozitivan i unutar dopuštenog raspona.");
    }
    return value;
  }
  function group(nested) {
    const counts = {};
    let tokens = 0;
    while (position < text.length && text[position] !== ")") {
      if (text[position] === "(") {
        position++;
        const inner = group(true);
        const factor = multiplier();
        for (const [symbol, count] of Object.entries(inner)) {
          counts[symbol] = (counts[symbol] || 0) + count * factor;
        }
      } else {
        const match = /^[A-Z][a-z]?/.exec(text.slice(position));
        if (!match || !elementsBySymbol[match[0]]) {
          throw new Error(`Nepoznat element ili znak na položaju ${position + 1}.`);
        }
        position += match[0].length;
        counts[match[0]] = (counts[match[0]] || 0) + multiplier();
      }
      tokens++;
      if (Object.values(counts).reduce((sum, count) => sum + count, 0) > MAX_FORMULA_ATOMS) {
        throw new Error(`Formula može sadržavati najviše ${MAX_FORMULA_ATOMS} atoma.`);
      }
    }
    if (!tokens) throw new Error("Prazne zagrade ili formula nisu dopuštene.");
    if (nested) {
      if (text[position] !== ")") throw new Error("Nedostaje zatvorena zagrada.");
      position++;
    }
    return counts;
  }
  const counts = group(false);
  if (position !== text.length) throw new Error("Višak zatvorene zagrade.");
  return counts;
}

export function formatFormula(counts) {
  return Object.entries(counts).filter(([, count]) => count > 0)
    .map(([symbol, count]) => symbol + (count === 1 ? "" : count)).join("");
}

export function atomVoices(counts, limit = 128) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (total > limit) throw new Error(`Za reprodukciju je dopušteno najviše ${limit} atomskih glasova.`);
  return Object.entries(counts).flatMap(([symbol, count]) => {
    const element = elementsBySymbol[symbol];
    if (!element || !Number.isInteger(count) || count < 0) throw new Error("Nevaljan sastav molekule.");
    return Array.from({ length: count }, () => ({ frequency: element.frequency, strength: 1, symbol }));
  });
}
