import data from "periodic-table-data/periodicTableData.json" with { type: "json" };

const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const croatianNames = {
  H: "Vodik", He: "Helij", Li: "Litij", Be: "Berilij", B: "Bor", C: "Ugljik",
  N: "Dušik", O: "Kisik", F: "Fluor", Ne: "Neon", Na: "Natrij", Mg: "Magnezij",
  Al: "Aluminij", Si: "Silicij", P: "Fosfor", S: "Sumpor", Cl: "Klor",
  Ar: "Argon", K: "Kalij", Ca: "Kalcij", Fe: "Željezo", Cu: "Bakar",
  Zn: "Cink", Ag: "Srebro", Au: "Zlato", Hg: "Živa", Pb: "Olovo", U: "Uran",
};
const groups = {
  "Nonmetal": "Nemetal", "Noble gas": "Plemeniti plin", "Alkali metal": "Alkalijski metal",
  "Alkaline earth metal": "Zemnoalkalijski metal", "Metalloid": "Polumetal",
  "Halogen": "Halogen", "Transition metal": "Prijelazni metal",
  "Post-transition metal": "Postprijelazni metal", "Lanthanide": "Lantanoid",
  "Actinide": "Aktinoid",
};

export function atomicFrequency(atomicNumber) {
  if (!Number.isInteger(atomicNumber) || atomicNumber < 1 || atomicNumber > 118) {
    throw new Error("Atomski broj mora biti od 1 do 118.");
  }
  return 261.625565 * 2 ** ((atomicNumber - 1) / 12);
}

export const elements = data.map(item => {
  const midi = 60 + item.atomicNumber - 1;
  return {
    number: item.atomicNumber,
    symbol: item.symbol,
    name: croatianNames[item.symbol] || item.name,
    mass: item.atomicMass,
    group: groups[item.groupBlock] || item.groupBlock || "Nije poznata",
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
