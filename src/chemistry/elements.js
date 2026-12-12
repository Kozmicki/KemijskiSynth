import data from "periodic-table-data/periodicTableData.json" with { type: "json" };

const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export function atomicFrequency(atomicNumber) {
  if (!Number.isInteger(atomicNumber) || atomicNumber < 1 || atomicNumber > 118) {
    throw new Error("Atomic number must be between 1 and 118.");
  }
  return 261.625565 * 2 ** ((atomicNumber - 1) / 12);
}

export const elements = data.map(item => {
  const midi = 60 + item.atomicNumber - 1;
  // Atomski broj preslikava se u kontinuirani kromatski niz koji započinje na C4.
  return {
    number: item.atomicNumber,
    symbol: item.symbol,
    name: item.name,
    mass: item.atomicMass,
    group: item.groupBlock || "Unknown",
    note: `${notes[midi % 12]}${Math.floor(midi / 12) - 1}`,
    frequency: atomicFrequency(item.atomicNumber),
  };
});

export const elementsBySymbol = Object.fromEntries(elements.map(element => [element.symbol, element]));

export const periods = [
  ["H", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "He"],
  ["Li", "Be", "", "", "", "", "", "", "", "", "", "", "B", "C", "N", "O", "F", "Ne"],
  ["Na", "Mg", "", "", "", "", "", "", "", "", "", "", "Al", "Si", "P", "S", "Cl", "Ar"],
  ["K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr"],
  ["Rb", "Sr", "Y", "Zr", "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn", "Sb", "Te", "I", "Xe"],
  ["Cs", "Ba", "La", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg", "Tl", "Pb", "Bi", "Po", "At", "Rn"],
  ["Fr", "Ra", "Ac", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds", "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og"],
];
export const lanthanides = ["Ce", "Pr", "Nd", "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu"];
export const actinides = ["Th", "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm", "Md", "No", "Lr"];
