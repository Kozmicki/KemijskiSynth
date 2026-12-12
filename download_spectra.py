#!/usr/bin/env python3
"""Download real JCAMP-DX IR spectra from the NIST Chemistry WebBook."""

from __future__ import annotations

import html
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import tempfile
import time
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urljoin
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
SPECTRA_DIR = ROOT / "spectra"
MANIFEST_PATH = SPECTRA_DIR / "manifest.json"
BASE_URL = "https://webbook.nist.gov"
USER_AGENT = "KemijskiSynth/1.0 (NIST Chemistry WebBook spectrum downloader)"

MOLECULES = (
    ("Acetone", "C3H6O", "acetone", "aceton.jdx"),
    ("Ethanol", "C2H6O", "ethanol", "etanol.jdx"),
    ("Dimethyl ether", "C2H6O", "dimethyl ether", "dimetil_eter.jdx"),
    ("Acetic acid", "C2H4O2", "acetic acid", "octena_kiselina.jdx"),
    ("Methanol", "CH4O", "methanol", "metanol.jdx"),
    ("Formaldehyde", "CH2O", "formaldehyde", "formaldehid.jdx"),
    ("Acetaldehyde", "C2H4O", "acetaldehyde", "acetaldehid.jdx"),
    ("Benzene", "C6H6", "benzene", "benzen.jdx"),
    ("Toluene", "C7H8", "toluene", "toluen.jdx"),
    ("Water", "H2O", "water", "voda.jdx"),
    ("Ammonia", "NH3", "ammonia", "amonijak.jdx"),
    ("Methane", "CH4", "methane", "metan.jdx"),
    ("Ethene", "C2H4", "ethylene", "eten.jdx"),
    ("Ethyne", "C2H2", "acetylene", "etin.jdx"),
    ("Carbon dioxide", "CO2", "carbon dioxide", "ugljikov_dioksid.jdx"),
    ("Carbon monoxide", "CO", "carbon monoxide", "ugljikov_monoksid.jdx"),
    ("Nitrogen dioxide", "NO2", "nitrogen dioxide", "dusikov_dioksid.jdx"),
    ("Sulfur dioxide", "SO2", "sulfur dioxide", "sumporov_dioksid.jdx"),
    ("Cyclohexane", "C6H12", "cyclohexane", "cikloheksan.jdx"),
    ("Glucose", "C6H12O6", "glucose", "glukoza.jdx"),
)

REQUIRED_HEADERS = ("TITLE", "DATA TYPE", "XUNITS", "YUNITS", "XYDATA")
NUMBER_PATTERN = re.compile(
    r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?"
)


class NISTPageParser(HTMLParser):
    """Extract the page title and links from a NIST compound page."""

    def __init__(self) -> None:
        super().__init__()
        self.title = ""
        self._in_title = False
        self._anchor_href: str | None = None
        self._anchor_text: list[str] = []
        self.links: list[tuple[str, str]] = []

    def handle_starttag(
        self, tag: str, attrs: list[tuple[str, str | None]]
    ) -> None:
        attributes = dict(attrs)
        if tag == "title":
            self._in_title = True
        elif tag == "a":
            self._anchor_href = attributes.get("href")
            self._anchor_text = []

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        if self._anchor_href is not None:
            self._anchor_text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        elif tag == "a" and self._anchor_href is not None:
            self.links.append(
                ("".join(self._anchor_text).strip(), self._anchor_href)
            )
            self._anchor_href = None
            self._anchor_text = []


def fetch_url(url: str, attempts: int = 3) -> bytes:
    """Fetch a URL with a descriptive user agent and bounded retries."""
    last_error: Exception | None = None
    for attempt in range(attempts):
        request = Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "text/html,application/octet-stream,*/*",
            },
        )
        try:
            with urlopen(request, timeout=40) as response:
                return response.read()
        except (HTTPError, URLError, TimeoutError) as error:
            last_error = error
            retryable = not isinstance(error, HTTPError) or error.code >= 500
            if not retryable or attempt + 1 == attempts:
                break
            time.sleep(2**attempt)

    if last_error is None:
        raise RuntimeError(f"Could not fetch {url}")
    raise RuntimeError(f"Could not fetch {url}: {last_error}") from last_error


def formula_composition(formula: str) -> dict[str, int]:
    compact = re.sub(r"\s+", "", formula)
    tokens = re.findall(r"([A-Z][a-z]?)(\d*)", compact)
    if not tokens or "".join(symbol + count for symbol, count in tokens) != compact:
        return {}
    composition: dict[str, int] = {}
    for symbol, count in tokens:
        composition[symbol] = composition.get(symbol, 0) + (
            int(count) if count else 1
        )
    return composition


def parse_nist_record(page: bytes) -> dict[str, Any]:
    text = page.decode("latin-1", errors="replace")
    parser = NISTPageParser()
    parser.feed(text)

    formula_match = re.search(
        r'"molecularFormula"\s*:\s*"([^"]+)"', text, flags=re.IGNORECASE
    )
    cas_match = re.search(
        r"CAS Registry Number:</strong>\s*(?:<a\b[^>]*>)?([^<\s]+)",
        text,
        flags=re.IGNORECASE,
    )
    ir_links = [
        href
        for label, href in parser.links
        if label.casefold() == "ir spectrum"
    ]

    return {
        "title": html.unescape(parser.title).strip(),
        "formula": formula_match.group(1) if formula_match else None,
        "cas_number": cas_match.group(1) if cas_match else None,
        "ir_links": ir_links,
    }


def validate_jcamp(payload: bytes) -> tuple[bool, str]:
    """Check required JCAMP headers and ensure numeric XY data is present."""
    text = payload.decode("latin-1", errors="replace")
    headers: dict[str, str] = {}
    data_lines: list[str] = []
    reading_xydata = False

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("##"):
            key, separator, value = line[2:].partition("=")
            normalized_key = key.strip().upper()
            if normalized_key == "XYDATA":
                reading_xydata = True
                headers[normalized_key] = value.strip()
                continue
            if normalized_key == "END":
                break
            if separator:
                headers[normalized_key] = value.strip()
            continue
        if reading_xydata:
            data_lines.append(line)

    missing = [key for key in REQUIRED_HEADERS if not headers.get(key)]
    if missing:
        return False, "Missing JCAMP-DX header(s): " + ", ".join(missing)
    if not data_lines:
        return False, "JCAMP-DX XYDATA section is empty."

    numeric_values = sum(
        len(NUMBER_PATTERN.findall(line)) for line in data_lines
    )
    if numeric_values < 10:
        return False, "JCAMP-DX XYDATA section has too few numeric data values."
    if not headers.get("END") and "##END" not in text.upper():
        return False, "JCAMP-DX file has no ##END record."
    return True, ""


def compound_page_url(query: str) -> str:
    params = urlencode({"Name": query, "Units": "SI"})
    return f"{BASE_URL}/cgi/cbook.cgi?{params}"


def spectrum_url(record_id: str) -> str:
    params = urlencode({"JCAMP": record_id, "Index": "1", "Type": "IR"})
    return f"{BASE_URL}/cgi/cbook.cgi?{params}"


def load_previous_manifest() -> dict[str, dict[str, Any]]:
    if not MANIFEST_PATH.exists():
        return {}
    try:
        entries = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return {
        item["file_name"]: item
        for item in entries
        if isinstance(item, dict) and isinstance(item.get("file_name"), str)
    }


def result_entry(
    molecule: tuple[str, str, str, str],
    *,
    cas_number: str | None = None,
    record_url: str,
    file_name: str,
    status: str,
    spectrum_source_url: str = "",
    reason: str = "",
) -> dict[str, Any]:
    name, formula, _, _ = molecule
    return {
        "name": name,
        "formula": formula,
        "cas_number": cas_number,
        "source": "NIST Chemistry WebBook",
        "record_url": record_url,
        "spectrum_url": spectrum_source_url,
        "file_name": file_name,
        "status": status,
        "reason": reason or None,
    }


def process_molecule(
    molecule: tuple[str, str, str, str],
    previous: dict[str, dict[str, Any]],
) -> tuple[dict[str, Any], bool, bool]:
    # Validan postojeći spektar preskače mrežno dohvaćanje; nevaljan se preuzima i zamjenjuje.
    name, formula, query, file_name = molecule
    output_path = SPECTRA_DIR / file_name
    record_url = compound_page_url(query)

    if output_path.exists():
        valid, reason = validate_jcamp(output_path.read_bytes())
        if valid:
            old = previous.get(file_name, {})
            entry = result_entry(
                molecule,
                cas_number=old.get("cas_number"),
                record_url=old.get("record_url", record_url),
                file_name=file_name,
                status="already_valid",
                spectrum_source_url=old.get("spectrum_url", ""),
            )
            return entry, bool(old.get("spectrum_url")), False
        print(f"  Existing file is invalid; retrying download: {reason}")

    try:
        page = fetch_url(record_url)
    except RuntimeError as error:
        return (
            result_entry(
                molecule,
                record_url=record_url,
                file_name=file_name,
                status="error",
                reason=str(error),
            ),
            False,
            False,
        )

    record = parse_nist_record(page)
    cas_number = record["cas_number"]
    record_formula = record["formula"]

    if (
        not record_formula
        or formula_composition(record_formula) != formula_composition(formula)
    ):
        return (
            result_entry(
                molecule,
                cas_number=cas_number,
                record_url=record_url,
                file_name=file_name,
                status="unavailable",
                reason=(
                    "NIST did not return the requested compound record "
                    f"(expected formula {formula}; returned {record_formula!r})."
                ),
            ),
            False,
            True,
        )

    if not cas_number:
        return (
            result_entry(
                molecule,
                record_url=record_url,
                file_name=file_name,
                status="error",
                reason="The NIST compound record has no CAS Registry Number.",
            ),
            False,
            False,
        )

    if not record["ir_links"]:
        return (
            result_entry(
                molecule,
                cas_number=cas_number,
                record_url=record_url,
                file_name=file_name,
                status="unavailable",
                reason="NIST record found, but it does not list an IR spectrum.",
            ),
            False,
            False,
        )

    ir_page_url = urljoin(BASE_URL, record["ir_links"][0])
    record_id_match = re.search(r"[?&]ID=(C\d+)", ir_page_url)
    if not record_id_match:
        return (
            result_entry(
                molecule,
                cas_number=cas_number,
                record_url=record_url,
                file_name=file_name,
                status="error",
                reason=f"Could not identify the NIST record ID from {ir_page_url}.",
            ),
            True,
            False,
        )

    jcamp_url = spectrum_url(record_id_match.group(1))
    try:
        payload = fetch_url(jcamp_url)
    except RuntimeError as error:
        return (
            result_entry(
                molecule,
                cas_number=cas_number,
                record_url=record_url,
                file_name=file_name,
                status="error",
                spectrum_source_url=jcamp_url,
                reason=str(error),
            ),
            True,
            False,
        )

    valid, reason = validate_jcamp(payload)
    if not valid:
        return (
            result_entry(
                molecule,
                cas_number=cas_number,
                record_url=record_url,
                file_name=file_name,
                status="error",
                spectrum_source_url=jcamp_url,
                reason=f"NIST response is not valid JCAMP-DX: {reason}",
            ),
            True,
            False,
        )

    temporary_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=SPECTRA_DIR, prefix=f".{file_name}.", suffix=".tmp", delete=False
        ) as temporary_file:
            temporary_file.write(payload)
            temporary_path = Path(temporary_file.name)
        os.replace(temporary_path, output_path)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()

    return (
        result_entry(
            molecule,
            cas_number=cas_number,
            record_url=record_url,
            file_name=file_name,
            status="downloaded",
            spectrum_source_url=jcamp_url,
        ),
        True,
        False,
    )


def write_readme(entries: list[dict[str, Any]]) -> None:
    downloaded = [item for item in entries if item["status"] in ("downloaded", "already_valid")]
    unavailable = [item for item in entries if item["status"] == "unavailable"]
    errors = [item for item in entries if item["status"] == "error"]

    lines = [
        "# NIST IR spectra",
        "",
        "The spectra are original JCAMP-DX files downloaded from the NIST Chemistry WebBook. "
        "The script does not generate or modify their contents.",
        "",
        "NIST permits copying and distributing its data with explicit attribution. "
        "See the [NIST data license terms](https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications); "
        "links to the original records are listed with each spectrum below. NIST does not endorse this project.",
        "",
        "## Available spectra",
        "",
    ]
    if downloaded:
        lines.extend(
            f"- {item['name']} ({item['formula']}, CAS {item['cas_number']}): "
            f"`{item['file_name']}` — [NIST record]({item['record_url']})"
            for item in downloaded
        )
    else:
        lines.append("- No valid downloaded spectra.")

    lines.extend(["", "## Unavailable spectra", ""])
    if unavailable:
        lines.extend(
            f"- {item['name']} ({item['formula']}, CAS "
            f"{item['cas_number'] or 'not found'}): {item['reason']}"
            for item in unavailable
        )
    else:
        lines.append("- None.")

    lines.extend(["", "## Download errors", ""])
    if errors:
        lines.extend(
            f"- {item['name']} ({item['formula']}): {item['reason']}"
            for item in errors
        )
    else:
        lines.append("- None.")

    lines.extend(
        [
            "",
            "## Downloading again",
            "",
            "Run `python3 download_spectra.py`. Existing valid files are skipped; invalid files are downloaded again.",
            "",
            "## Legacy native application",
            "",
            "On macOS, run `./run_native_synth.command` from the project folder or double-click it "
            "to open the separate SwiftUI desktop application; it requires a Swift compiler and `python3`. "
            "Select a molecule and melody or faithful mode, or click atoms in the periodic table. "
            "The play/load control reuses valid cached audio and metadata even after the application closes, "
            "or generates audio if none exists. The first playback after an upgrade must generate a new file "
            "because earlier WAVs lack the required metadata or separate atomic layers. The regenerate control "
            "forces a new file. The cache is in `generated_audio/native_cache`; older WAV files remain untouched.",
            "",
            "Melodies loop at 0–300 BPM (0 pauses the melody). Stop silences all sounds and prevents "
            "automatic playback if generation is in progress. Use the individual atom button in the current "
            "playback section to hear one atom; restarting restores all selected atoms. Multiple atoms are "
            "separate layers at a uniform safe level; very high atomic frequencies are shifted down by octaves "
            "into the audible range.",
            "",
            "The native AudioEngine processes all sources live with low-pass, high-pass, band-pass and notch "
            "filtering, LFO, transposition, ADSR, distortion, chorus, phaser, delay, reverb and trance gate. "
            "Delay can sync to BPM (up to 2 s), and the gate follows BPM for all sources. Phaser approximates "
            "moving notch filters; gate is controlled by periodic updates rather than a separate analog device. "
            "Processing is heard during playback but not written to WAV. IR peak-to-element assignments are "
            "approximate, not measurements of individual atoms.",
            "",
        ]
    )
    (SPECTRA_DIR / "README.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    # Svaki rezultat se najprije skuplja u manifest, pa se iz njega generira NIST README sažetak.
    SPECTRA_DIR.mkdir(parents=True, exist_ok=True)
    previous = load_previous_manifest()
    entries: list[dict[str, Any]] = []
    found = 0
    downloaded = 0
    already_valid = 0

    for index, molecule in enumerate(MOLECULES):
        print(f"[{index + 1}/{len(MOLECULES)}] {molecule[0]} ({molecule[1]})")
        entry, has_ir, is_unavailable = process_molecule(molecule, previous)
        entries.append(entry)
        found += int(has_ir)
        downloaded += int(entry["status"] == "downloaded")
        already_valid += int(entry["status"] == "already_valid")
        print(f"  Status: {entry['status']}")
        if entry["reason"]:
            print(f"  Razlog: {entry['reason']}")
        if index + 1 < len(MOLECULES):
            time.sleep(0.35)

    MANIFEST_PATH.write_text(
        json.dumps(entries, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    write_readme(entries)

    unavailable = sum(entry["status"] == "unavailable" for entry in entries)
    errors = sum(entry["status"] == "error" for entry in entries)
    available = sum(
        entry["status"] in ("downloaded", "already_valid") for entry in entries
    )
    print("\nSažetak:")
    print(f"  Spektara pronađeno u NIST-u: {found}")
    print(f"  Valjanih spektara preuzeto i dostupno ukupno: {available}")
    print(f"  Novo preuzeto u ovom pokretanju: {downloaded}")
    print(f"  Već valjanih datoteka preskočeno: {already_valid}")
    print(f"  Spektara nedostupno: {unavailable}")
    print(f"  Pogreške preuzimanja/validacije: {errors}")


if __name__ == "__main__":
    main()
