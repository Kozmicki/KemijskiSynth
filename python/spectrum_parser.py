"""Read uncompressed JCAMP-DX IR spectra without modifying their measurements."""

from __future__ import annotations

import math
import re
from pathlib import Path


NUMBER = re.compile(r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?")


def _numbers(line: str) -> list[float]:
    line = line.split("$$", 1)[0].strip()
    remainder = NUMBER.sub("", line)
    if remainder.strip(" \t,;()"):
        raise ValueError("Nepodržan zapis JCAMP podataka (npr. komprimirani SQZ/DIF/DUP).")
    values = [float(match.group()) for match in NUMBER.finditer(line)]
    if not all(math.isfinite(value) for value in values):
        raise ValueError("Spektar sadrži nevaljan broj.")
    return values


def parse_jcamp(path: Path) -> dict[str, object]:
    headers: dict[str, str] = {}
    lines: list[str] = []
    section = ""
    saw_end = False
    for raw_line in path.read_bytes().decode("latin-1").splitlines():
        line = raw_line.strip()
        if line.startswith("##"):
            key, separator, value = line[2:].partition("=")
            key = key.strip().upper()
            if not separator:
                raise ValueError(f"Neispravno JCAMP zaglavlje: {line[:100]}")
            if key == "END":
                saw_end = True
                break
            if key in ("XYDATA", "PEAK TABLE", "PEAKTABLE"):
                if section:
                    raise ValueError("Više podatkovnih blokova nije podržano.")
                section = "XYDATA" if key == "XYDATA" else "PEAK TABLE"
                if section == "XYDATA" and re.sub(r"\s+", "", value).upper() != "(X++(Y..Y))":
                    raise ValueError(f"Nepodržan XYDATA format: {value}")
                continue
            if section:
                raise ValueError(f"Neočekivano zaglavlje nakon podatkovnog bloka: {key}")
            headers[key] = value.strip()
        elif section and line and not line.startswith("$$"):
            lines.append(line)
    if not saw_end or not section or not lines:
        raise ValueError("JCAMP datoteka nema potpun podatkovni blok i ##END.")

    x_units = headers.get("XUNITS", "").strip().upper()
    y_units = headers.get("YUNITS", "").strip()
    if not y_units:
        raise ValueError("Nedostaje ##YUNITS.")
    if x_units not in ("MICROMETERS", "MICROMETER", "MICRONS", "UM", "µM", "1/CM",
                       "CM-1", "CM^-1", "WAVENUMBERS"):
        raise ValueError(f"Nepodržana ili nedostajuća jedinica X osi: {x_units!r}.")

    try:
        x_factor = float(headers.get("XFACTOR", "1"))
        y_factor = float(headers.get("YFACTOR", "1"))
        count = int(headers["NPOINTS"]) if "NPOINTS" in headers else None
        if not math.isfinite(x_factor) or not math.isfinite(y_factor) or x_factor == 0:
            raise ValueError("Nevaljan XFACTOR ili YFACTOR.")
        if count is not None and count <= 0:
            raise ValueError("NPOINTS mora biti pozitivan.")
        if section == "XYDATA":
            if "DELTAX" in headers:
                delta = float(headers["DELTAX"])
            elif count and count > 1 and "FIRSTX" in headers and "LASTX" in headers:
                delta = (float(headers["LASTX"]) - float(headers["FIRSTX"])) / (count - 1)
            else:
                raise ValueError("XYDATA zahtijeva DELTAX ili FIRSTX, LASTX i NPOINTS.")
            if not math.isfinite(delta) or delta == 0:
                raise ValueError("Nevaljan DELTAX.")
    except (ValueError, OverflowError) as error:
        raise ValueError(f"Neispravne numeričke vrijednosti zaglavlja: {error}") from error

    points: list[tuple[float, float]] = []
    for line in lines:
        values = _numbers(line)
        if section == "XYDATA":
            if len(values) < 2:
                raise ValueError("XYDATA red mora sadržavati X i barem jednu Y vrijednost.")
            points.extend((values[0] * x_factor + index * delta, value * y_factor)
                          for index, value in enumerate(values[1:]))
        else:
            if len(values) % 2:
                raise ValueError("PEAK TABLE mora sadržavati parove X,Y.")
            points.extend((values[index] * x_factor, values[index + 1] * y_factor)
                          for index in range(0, len(values), 2))
    if count is not None and len(points) != count:
        raise ValueError(f"NPOINTS je {count}, a učitano je {len(points)} točaka.")
    if not points or any(x <= 0 or not math.isfinite(x) or not math.isfinite(y) for x, y in points):
        raise ValueError("Spektar sadrži nevaljane X ili Y vrijednosti.")

    if x_units in ("MICROMETERS", "MICROMETER", "MICRONS", "UM", "µM"):
        points = [(10000 / x, y) for x, y in points]
    points.sort(key=lambda point: point[0])

    upper_y = y_units.upper()
    warning = ""
    if "TRANSMITTANCE" in upper_y:
        percent = "%" in upper_y or "PERCENT" in upper_y
        maximum = 100.0 if percent else 1.0
        if any(y < -0.2 * maximum or y > 1.2 * maximum for _, y in points):
            raise ValueError(
                "Transmitancija je izvan raspona jedinice; označite postotke u YUNITS."
            )
        if any(y < 0 or y > maximum for _, y in points):
            warning = "Izvorna transmitancija sadrži vrijednosti izvan uobičajenog raspona; nisu odrezane."
        points = [(x, 1 - y / maximum) for x, y in points]
        y_label = "Apsorpcijski signal (1 − T)"
        playable = True
    elif "ABSORBANCE" in upper_y:
        y_label = f"Apsorbancija ({y_units})"
        playable = True
    elif upper_y == "(MICROMOL/MOL)-1M-1 (BASE 10)":
        y_label = f"Apsorpcijski koeficijent ({y_units})"
        playable = True
    else:
        y_label = f"Izvorni signal ({y_units})"
        playable = False
        warning = "Nepoznata Y jedinica: prikazani su izvorni podaci, ali IR sonifikacija je isključena."
    if section == "PEAK TABLE":
        warning = (warning + " " if warning else "") + (
            "Tablica vrhova ne sadrži cijeli spektar; pozadinski IR sloj nije dostupan."
        )

    return {
        "title": headers.get("TITLE", path.stem),
        "formula": re.sub(r"\s+", "", headers.get("MOLFORM", "")),
        "sourceReference": headers.get("SOURCE REFERENCE", ""),
        "xUnits": "cm⁻¹",
        "originalXUnits": x_units,
        "originalYUnits": y_units,
        "yLabel": y_label,
        "section": section,
        "points": points,
        "playable": playable,
        "fractionalSignal": "TRANSMITTANCE" in upper_y,
        "warning": warning,
    }
