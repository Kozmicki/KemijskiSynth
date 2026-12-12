import { elementsBySymbol } from "./elements.js";

const MAX_FORMULA_ATOMS = 100000;

export function parseFormula(input) {
  const text = input.trim();
  if (!text) throw new Error("Enter a chemical formula.");
  let position = 0;
  // Rekurzivni parser obrađuje ugniježdene zagrade i njihove množitelje pri brojanju atoma.
  function multiplier() {
    const match = /^\d+/.exec(text.slice(position));
    if (!match) return 1;
    position += match[0].length;
    const value = Number(match[0]);
    if (!Number.isSafeInteger(value) || value < 1 || value > MAX_FORMULA_ATOMS) {
      throw new Error("Subscript must be positive and within the allowed range.");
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
          throw new Error(`Unknown element or character at position ${position + 1}.`);
        }
        position += match[0].length;
        counts[match[0]] = (counts[match[0]] || 0) + multiplier();
      }
      tokens++;
      if (Object.values(counts).reduce((sum, count) => sum + count, 0) > MAX_FORMULA_ATOMS) {
        throw new Error(`Formula can contain at most ${MAX_FORMULA_ATOMS} atoms.`);
      }
    }
    if (!tokens) throw new Error("Empty parentheses or formula are not allowed.");
    if (nested) {
      if (text[position] !== ")") throw new Error("Missing closing parenthesis.");
      position++;
    }
    return counts;
  }
  const counts = group(false);
  if (position !== text.length) throw new Error("Unexpected closing parenthesis.");
  return counts;
}

export function parseMoleculeFormulas(input) {
  const text = input.trim();
  if (!text) throw new Error("Enter a chemical formula.");
  const formulas = text.split(",").map(formula => formula.trim());
  if (formulas.some(formula => !formula)) {
    throw new Error("Enter a molecular formula on both sides of each comma.");
  }
  const molecules = formulas.map(parseFormula);
  const total = molecules.reduce((sum, counts) =>
    sum + Object.values(counts).reduce((moleculeTotal, count) => moleculeTotal + count, 0), 0);
  if (total > MAX_FORMULA_ATOMS) {
    throw new Error(`Formula can contain at most ${MAX_FORMULA_ATOMS} atoms.`);
  }
  return molecules;
}

export function formatFormula(counts) {
  return Object.entries(counts).filter(([, count]) => count > 0)
    .map(([symbol, count]) => symbol + (count === 1 ? "" : count)).join("");
}

export function atomVoices(counts, limit = 128) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (total > limit) throw new Error(`Playback supports at most ${limit} atomic voices.`);
  // Svaki atom iste vrste stvara zaseban glas jednake frekvencije i punu početnu jakost.
  return Object.entries(counts).flatMap(([symbol, count]) => {
    const element = elementsBySymbol[symbol];
    if (!element || !Number.isInteger(count) || count < 0) throw new Error("Invalid molecular composition.");
    return Array.from({ length: count }, () => ({ frequency: element.frequency, strength: 1, symbol }));
  });
}
