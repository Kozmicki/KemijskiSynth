
import csv
import math
import re
import struct
import sys
import wave
from array import array
from pathlib import Path

# ============================================================
# KEMIJSKI SINTETIZATOR
#
# SLOJ 1: svaki atom daje svoj ton
# SLOJ 2: svaki IR spektralni vrh daje dodatni ton
# SLOJ 3: cijeli IR spektar daje pozadinski zvuk
#
# Izravno čita JCAMP-DX (.jdx) i CSV datoteke.
# ============================================================

# Atom, spektralni vrh i pozadinski spektar razdvojeni su slojevi istog stereo WAV signala.
SAMPLE_RATE = 44100
DURATION = 8.0
OCTAVE_DIVISOR = 2 ** 37
BACKGROUND_BINS = 36

BASE_FREQUENCY = 261.625565

ELEMENTS = [
    "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne",
    "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar",
    "K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe",
    "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se",
    "Br", "Kr", "Rb", "Sr", "Y", "Zr", "Nb", "Mo",
    "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn",
    "Sb", "Te", "I", "Xe", "Cs", "Ba", "La", "Ce",
    "Pr", "Nd", "Pm", "Sm", "Eu", "Gd", "Tb", "Dy",
    "Ho", "Er", "Tm", "Yb", "Lu", "Hf", "Ta", "W",
    "Re", "Os", "Ir", "Pt", "Au", "Hg", "Tl", "Pb",
    "Bi", "Po", "At", "Rn", "Fr", "Ra", "Ac", "Th",
    "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf",
    "Es", "Fm", "Md", "No", "Lr", "Rf", "Db", "Sg",
    "Bh", "Hs", "Mt", "Ds", "Rg", "Cn", "Nh", "Fl",
    "Mc", "Lv", "Ts", "Og"
]

ATOMIC_NUMBER = {
    symbol: index + 1
    for index, symbol in enumerate(ELEMENTS)
}


def parse_formula(formula):
    tokens = re.findall(r"([A-Z][a-z]?)([0-9]*)", formula)

    if not tokens:
        raise ValueError("Neispravna kemijska formula.")

    if "".join(a + b for a, b in tokens) != formula:
        raise ValueError(
            "Formula mora biti bez zagrada, npr. C3H6O."
        )

    atoms = []

    for symbol, count_text in tokens:
        if symbol not in ATOMIC_NUMBER:
            raise ValueError(f"Nepoznat element: {symbol}")

        count = int(count_text) if count_text else 1

        if count < 1:
            raise ValueError("Broj atoma mora biti pozitivan.")

        atoms.extend([symbol] * count)

    return atoms


def element_frequency(symbol):
    atomic_number = ATOMIC_NUMBER[symbol]

    return BASE_FREQUENCY * (
        2 ** ((atomic_number - 1) / 12)
    )


def read_jcamp(path):
    """Čita jednostavni JCAMP-DX XYDATA format."""

    # JCAMP vrijednosti pretvaraju se u zajednički raspored cm⁻¹ i normaliziranu intenzitetnu os.
    header = {}
    data_lines = []
    reading_data = False

    with open(path, "r", encoding="latin-1") as file:
        for raw_line in file:
            line = raw_line.strip()

            if not line:
                continue

            if line.startswith("##"):
                if line.upper().startswith("##XYDATA="):
                    reading_data = True
                    continue

                if line.upper().startswith("##END"):
                    break

                if not reading_data and "=" in line:
                    key, value = line[2:].split("=", 1)
                    header[key.strip().upper()] = value.strip()

                continue

            if reading_data:
                data_lines.append(line)

    if not data_lines:
        raise ValueError("JCAMP-DX ne sadrži XYDATA podatke.")

    x_units = header.get("XUNITS", "").upper()
    y_units = header.get("YUNITS", "").upper()

    first_x = float(header.get("FIRSTX", "0"))
    delta_x = float(header.get("DELTAX", "0"))

    if delta_x == 0:
        raise ValueError("JCAMP-DX nema valjanu DELTAX vrijednost.")

    spectrum = []

    number_pattern = re.compile(
        r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?"
    )

    for line in data_lines:
        values = number_pattern.findall(line)

        if len(values) < 2:
            continue

        numbers = [float(value) for value in values]

        x_start = numbers[0]
        y_values = numbers[1:]

        for index, intensity in enumerate(y_values):
            x = x_start + index * delta_x

            if x <= 0:
                continue

            if x_units in ("MICROMETERS", "MICROMETER", "UM"):
                wavenumber = 10000.0 / x

            elif x_units in ("1/CM", "CM-1", "CM^-1", "WAVENUMBERS"):
                wavenumber = x

            else:
                raise ValueError(
                    f"Nepoznata jedinica X osi: {x_units}"
                )

            spectrum.append((wavenumber, intensity))

    if len(spectrum) < 10:
        raise ValueError("Premalo mjernih točaka u JCAMP-DX datoteci.")

    spectrum.sort(key=lambda point: point[0])

    # Pretvaranje transmitancije u apsorpciju.
    if "TRANSMITTANCE" in y_units:
        maximum = max(y for _, y in spectrum)

        if maximum > 1.5:
            spectrum = [
                (x, 1.0 - y / 100.0)
                for x, y in spectrum
            ]
        else:
            spectrum = [
                (x, 1.0 - y)
                for x, y in spectrum
            ]

    elif "ABSORBANCE" not in y_units:
        print(
            f"Upozorenje: nepoznata Y jedinica: {y_units}"
        )

    minimum = min(y for _, y in spectrum)
    maximum = max(y for _, y in spectrum)
    spread = maximum - minimum

    if spread == 0:
        raise ValueError("Spektar nema promjenu intenziteta.")

    spectrum = [
        (x, (y - minimum) / spread)
        for x, y in spectrum
    ]

    return spectrum, header


def read_csv(path):
    spectrum = []

    with open(path, "r", encoding="utf-8-sig") as file:
        reader = csv.reader(file)

        for row in reader:
            if len(row) < 2:
                continue

            try:
                x = float(row[0].strip().replace(",", "."))
                y = float(row[1].strip().replace(",", "."))
            except ValueError:
                continue

            if x > 0 and math.isfinite(x) and math.isfinite(y):
                spectrum.append((x, y))

    if len(spectrum) < 10:
        raise ValueError("CSV nema dovoljno mjernih podataka.")

    spectrum.sort(key=lambda point: point[0])

    minimum = min(y for _, y in spectrum)
    maximum = max(y for _, y in spectrum)

    if maximum == minimum:
        raise ValueError("CSV spektar nema promjenu intenziteta.")

    return [
        (x, (y - minimum) / (maximum - minimum))
        for x, y in spectrum
    ], {}


def read_spectrum(path):
    extension = Path(path).suffix.lower()

    if extension == ".jdx":
        return read_jcamp(path)

    if extension == ".csv":
        spectrum, header = read_csv(path)
        return spectrum, header

    raise ValueError("Podržani formati su .jdx i .csv.")


def find_peaks(spectrum):
    """Pronalazi lokalne vrhove apsorpcije."""

    candidates = []

    for i in range(1, len(spectrum) - 1):
        x, y = spectrum[i]
        left = spectrum[i - 1][1]
        right = spectrum[i + 1][1]

        if y > left and y >= right and y >= 0.12:
            candidates.append((x, y))

    candidates.sort(key=lambda p: p[1], reverse=True)

    selected = []

    for x, intensity in candidates:
        if all(abs(x - old_x) >= 25 for old_x, _ in selected):
            selected.append((x, intensity))

        if len(selected) >= 16:
            break

    return sorted(selected)


def ir_frequency(wavenumber):
    speed_of_light_cm = 29979245800.0

    return (
        speed_of_light_cm * wavenumber
    ) / OCTAVE_DIVISOR


def make_background(spectrum):
    """Pretvara cijeli spektar u skup pozadinskih tonova."""

    minimum_x = spectrum[0][0]
    maximum_x = spectrum[-1][0]

    bins = []

    for index in range(BACKGROUND_BINS):
        lower = minimum_x + (
            (maximum_x - minimum_x)
            * index / BACKGROUND_BINS
        )

        upper = minimum_x + (
            (maximum_x - minimum_x)
            * (index + 1) / BACKGROUND_BINS
        )

        points = [
            (x, y)
            for x, y in spectrum
            if lower <= x < upper
        ]

        if not points:
            continue

        average_x = sum(x for x, _ in points) / len(points)
        average_y = sum(y for _, y in points) / len(points)

        if average_y > 0.01:
            bins.append((average_x, average_y))

    return bins


def pan_values(position):
    position = max(-1.0, min(1.0, position))

    left = math.sqrt((1.0 - position) / 2.0)
    right = math.sqrt((1.0 + position) / 2.0)

    return left, right


def add_tone(left, right, frequency, amplitude, pan, phase=0.0):
    """Dodaje jedan sinusni glas u stereo signal."""

    if frequency <= 0 or frequency >= SAMPLE_RATE / 2:
        return

    left_gain, right_gain = pan_values(pan)

    total_samples = len(left)
    angular_step = 2.0 * math.pi * frequency / SAMPLE_RATE

    fade_in = int(SAMPLE_RATE * 0.12)
    fade_out = int(SAMPLE_RATE * 0.35)

    for i in range(total_samples):
        envelope = 1.0

        if i < fade_in:
            envelope *= i / fade_in

        remaining = total_samples - i

        if remaining < fade_out:
            envelope *= remaining / fade_out

        sample = math.sin(phase + angular_step * i)
        sample *= amplitude * envelope

        left[i] += sample * left_gain
        right[i] += sample * right_gain


def generate_audio(atoms, peaks, background, output_path):
    total_samples = int(SAMPLE_RATE * DURATION)

    left = array("f", [0.0]) * total_samples
    right = array("f", [0.0]) * total_samples

    # SLOJ 1: svaki atom zasebno.

    print("\nDodajem atomske tonove...")

    for index, symbol in enumerate(atoms):
        frequency = element_frequency(symbol)

        pan = (
            index / max(1, len(atoms) - 1)
        ) * 1.6 - 0.8

        add_tone(
            left,
            right,
            frequency,
            0.16,
            pan,
            index * 0.73
        )

    # SLOJ 2: spektralni vrhovi.

    print("Dodajem IR vrhove...")

    for index, (wavenumber, intensity) in enumerate(peaks):
        frequency = ir_frequency(wavenumber)

        add_tone(
            left,
            right,
            frequency,
            0.24 * math.sqrt(intensity),
            ((index % 7) - 3) / 4.0,
            index * 0.41
        )

    # SLOJ 3: pozadinski spektar.

    print("Dodajem pozadinski spektar...")

    for index, (wavenumber, intensity) in enumerate(background):
        frequency = ir_frequency(wavenumber)

        add_tone(
            left,
            right,
            frequency,
            0.035 * math.sqrt(intensity),
            ((index % 9) - 4) / 5.0,
            index * 0.19
        )

    # Normalizacija zvuka.

    print("Normaliziram zvuk...")

    peak_level = max(
        max(abs(value) for value in left),
        max(abs(value) for value in right)
    )

    if peak_level == 0:
        raise ValueError("Generirani zvuk je prazan.")

    gain = 0.92 / peak_level

    with wave.open(str(output_path), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)

        frames = bytearray()

        for i in range(total_samples):
            l = int(max(-1, min(1, left[i] * gain)) * 32767)
            r = int(max(-1, min(1, right[i] * gain)) * 32767)

            frames.extend(struct.pack("<hh", l, r))

        wav.writeframes(frames)


def main():
    if len(sys.argv) != 4:
        print(
            "\nKEMIJSKI SINTETIZATOR\n"
            "--------------------\n"
            "Upotreba:\n"
            "python3 kemijski_synth.py FORMULA SPEKTAR.jdx IZLAZ.wav\n\n"
            "Primjer:\n"
            "python3 kemijski_synth.py C3H6O aceton.jdx aceton.wav\n"
        )
        return

    formula = sys.argv[1]
    input_path = Path(sys.argv[2])
    output_path = Path(sys.argv[3])

    if not input_path.exists():
        raise FileNotFoundError(
            f"Ne postoji datoteka: {input_path}"
        )

    atoms = parse_formula(formula)

    spectrum, header = read_spectrum(input_path)

    peaks = find_peaks(spectrum)
    background = make_background(spectrum)

    generate_audio(
        atoms,
        peaks,
        background,
        output_path
    )

    print("\n===================================")
    print("KEMIJSKI SINTETIZATOR - REZULTAT")
    print("===================================")

    print("Naziv:", header.get("TITLE", "Nepoznato"))
    print("Formula:", formula)
    print("Atomi:", " ".join(atoms))
    print("Broj atoma:", len(atoms))
    print("Broj mjernih točaka:", len(spectrum))
    print("Broj IR vrhova:", len(peaks))
    print("Broj pozadinskih tonova:", len(background))

    print("\nIR vrhovi:")

    for x, intensity in peaks:
        print(
            f"{x:9.2f} cm-1"
            f"  ->  {ir_frequency(x):8.2f} Hz"
            f"  intenzitet: {intensity:.3f}"
        )

    print("\nSpremljeno:", output_path.resolve())
    print("Gotovo!")


if __name__ == "__main__":
    main()
