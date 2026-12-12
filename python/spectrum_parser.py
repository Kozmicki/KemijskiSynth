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
        raise ValueError("Unsupported JCAMP data format (e.g. compressed SQZ/DIF/DUP).")
    values = [float(match.group()) for match in NUMBER.finditer(line)]
    if not all(math.isfinite(value) for value in values):
        raise ValueError("Spectrum contains an invalid number.")
    return values


def parse_jcamp(path: Path) -> dict[str, object]:
    # Parser prihvaća samo nekomprimirane blokove; svako pretvaranje osi ostaje eksplicitno i provjerljivo.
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
                raise ValueError(f"Invalid JCAMP header: {line[:100]}")
            if key == "END":
                saw_end = True
                break
            if key in ("XYDATA", "PEAK TABLE", "PEAKTABLE"):
                if section:
                    raise ValueError("Multiple data blocks are not supported.")
                section = "XYDATA" if key == "XYDATA" else "PEAK TABLE"
                if section == "XYDATA" and re.sub(r"\s+", "", value).upper() != "(X++(Y..Y))":
                    raise ValueError(f"Unsupported XYDATA format: {value}")
                continue
            if section:
                raise ValueError(f"Unexpected header after data block: {key}")
            headers[key] = value.strip()
        elif section and line and not line.startswith("$$"):
            lines.append(line)
    if not saw_end or not section or not lines:
        raise ValueError("JCAMP file lacks a complete data block and ##END.")

    x_units = headers.get("XUNITS", "").strip().upper()
    y_units = headers.get("YUNITS", "").strip()
    if not y_units:
        raise ValueError("Missing ##YUNITS.")
    if x_units not in ("MICROMETERS", "MICROMETER", "MICRONS", "UM", "µM", "1/CM",
                       "CM-1", "CM^-1", "WAVENUMBERS"):
        raise ValueError(f"Unsupported or missing X axis unit: {x_units!r}.")

    try:
        x_factor = float(headers.get("XFACTOR", "1"))
        y_factor = float(headers.get("YFACTOR", "1"))
        count = int(headers["NPOINTS"]) if "NPOINTS" in headers else None
        if not math.isfinite(x_factor) or not math.isfinite(y_factor) or x_factor == 0:
            raise ValueError("Invalid XFACTOR or YFACTOR.")
        if count is not None and count <= 0:
            raise ValueError("NPOINTS must be positive.")
        if section == "XYDATA":
            if "DELTAX" in headers:
                delta = float(headers["DELTAX"])
            elif count and count > 1 and "FIRSTX" in headers and "LASTX" in headers:
                delta = (float(headers["LASTX"]) - float(headers["FIRSTX"])) / (count - 1)
            else:
                raise ValueError("XYDATA requires DELTAX or FIRSTX, LASTX and NPOINTS.")
            if not math.isfinite(delta) or delta == 0:
                raise ValueError("Invalid DELTAX.")
    except (ValueError, OverflowError) as error:
        raise ValueError(f"Invalid numeric header values: {error}") from error

    points: list[tuple[float, float]] = []
    for line in lines:
        values = _numbers(line)
        if section == "XYDATA":
            if len(values) < 2:
                raise ValueError("XYDATA row must contain X and at least one Y value.")
            points.extend((values[0] * x_factor + index * delta, value * y_factor)
                          for index, value in enumerate(values[1:]))
        else:
            if len(values) % 2:
                raise ValueError("PEAK TABLE must contain X,Y pairs.")
            points.extend((values[index] * x_factor, values[index + 1] * y_factor)
                          for index in range(0, len(values), 2))
    if count is not None and len(points) != count:
        raise ValueError(f"NPOINTS is {count}, but {len(points)} points were loaded.")
    if not points or any(x <= 0 or not math.isfinite(x) or not math.isfinite(y) for x, y in points):
        raise ValueError("Spectrum contains invalid X or Y values.")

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
                "Transmittance is outside the unit range; mark percentages in YUNITS."
            )
        if any(y < 0 or y > maximum for _, y in points):
            warning = "Original transmittance contains values outside the usual range; they were not clipped."
        points = [(x, 1 - y / maximum) for x, y in points]
        y_label = "Absorption signal (1 − T)"
        playable = True
    elif "ABSORBANCE" in upper_y:
        y_label = f"Absorbance ({y_units})"
        playable = True
    elif upper_y == "(MICROMOL/MOL)-1M-1 (BASE 10)":
        y_label = f"Absorption coefficient ({y_units})"
        playable = True
    else:
        y_label = f"Original signal ({y_units})"
        playable = False
        warning = "Unknown Y unit: original data is shown, but IR sonification is disabled."
    if section == "PEAK TABLE":
        warning = (warning + " " if warning else "") + (
            "The peak table does not contain a full spectrum; the IR background layer is unavailable."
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
