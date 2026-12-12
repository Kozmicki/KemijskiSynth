#!/usr/bin/env python3
"""Render and cache audio for the native macOS synthesizer."""

from __future__ import annotations

import argparse
from array import array
from contextlib import redirect_stdout
import hashlib
import io
import json
import os
from pathlib import Path
import struct
import tempfile
import wave

import kemijski_synth as synth
from kemijski_synth_ui import ROOT, SPECTRA_DIR, available_molecules, generate_wav


CACHE_DIR = ROOT / "generated_audio" / "native_cache"


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def request_key(request: dict[str, object]) -> str:
    # Ključ obuhvaća zahtjev, spektar i rendere koji ga mogu utjecati, pa nevažeći izvor ne koristi stari cache.
    dependencies = [
        ROOT / "kemijski_synth.py",
        ROOT / "kemijski_synth_ui.py",
        ROOT / "sonification.py",
        Path(__file__).resolve(),
    ]
    if request["kind"] == "molecule":
        molecule = next(
            (entry for entry in available_molecules()
             if entry["file_name"] == request.get("file_name")),
            None,
        )
        if molecule is None:
            raise ValueError("Odaberite molekulu s valjanim NIST spektrom.")
        dependencies.append(SPECTRA_DIR / molecule["file_name"])
        request = {**request, "formula": molecule["formula"]}

    digest = hashlib.sha256(json.dumps(request, sort_keys=True).encode())
    for path in dependencies:
        digest.update(file_hash(path).encode("ascii"))
    return digest.hexdigest()


def valid_wav(path: Path, expected_hash: str) -> bool:
    try:
        with wave.open(str(path), "rb") as audio:
            if audio.getnchannels() != 2 or audio.getnframes() <= 0:
                return False
        return file_hash(path) == expected_hash
    except (OSError, EOFError, wave.Error):
        return False


def load_cached(directory: Path, request: dict[str, object]) -> dict[str, object] | None:
    try:
        data = json.loads((directory / "metadata.json").read_text(encoding="utf-8"))
        if data["request"] != request:
            return None
        files = data["files"]
        if not isinstance(files, dict) or not files:
            return None
        for name, digest in files.items():
            if (
                not isinstance(name, str)
                or Path(name).name != name
                or not isinstance(digest, str)
                or not valid_wav(directory / name, digest)
            ):
                return None
        result = data["result"]
        if not isinstance(result, dict):
            return None
        referenced = [result["path"]] if result["path"] else list(result["stems"].values())
        if not referenced or any(name not in files for name in referenced):
            return None
        return {
            **result,
            "path": str(directory / result["path"]) if result["path"] else "",
            "stems": {symbol: str(directory / name) for symbol, name in result["stems"].items()},
            "cached": True,
        }
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None


def render_atom(symbol: str, index: int, count: int, path: Path) -> None:
    frequency = synth.element_frequency(symbol)
    while frequency >= min(8000, synth.SAMPLE_RATE / 2):
        frequency /= 2
    samples = int(synth.SAMPLE_RATE * synth.DURATION)
    left = array("f", [0.0]) * samples
    right = array("f", [0.0]) * samples
    pan = index / max(1, count - 1) * 1.6 - 0.8
    synth.add_tone(left, right, frequency, 0.16, pan, index * 0.73)
    gain = 0.92 / (0.16 * count)
    frames = bytearray(samples * 4)
    for offset, (left_sample, right_sample) in enumerate(zip(left, right)):
        struct.pack_into(
            "<hh", frames, offset * 4,
            int(left_sample * gain * 32767), int(right_sample * gain * 32767),
        )
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(synth.SAMPLE_RATE)
        wav.writeframes(frames)


def render(request: dict[str, object], *, force: bool = False) -> dict[str, object]:
    directory = CACHE_DIR / request_key(request)
    if not force:
        cached = load_cached(directory, request)
        if cached is not None:
            return cached

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-", dir=CACHE_DIR) as temporary:
        temp_dir = Path(temporary)
        stems: dict[str, str] = {}
        if request["kind"] == "elements":
            symbols = request["symbols"]
            if (
                not isinstance(symbols, list)
                or not symbols
                or any(not isinstance(symbol, str) or symbol not in synth.ATOMIC_NUMBER
                       for symbol in symbols)
                or len(set(symbols)) != len(symbols)
            ):
                raise ValueError("Odaberite jedan ili više valjanih elemenata.")
            symbols = sorted(symbols, key=synth.ATOMIC_NUMBER.__getitem__)
            for index, symbol in enumerate(symbols):
                path = temp_dir / f"atom_{symbol}.wav"
                render_atom(symbol, index, len(symbols), path)
                stems[symbol] = path.name
            result: dict[str, object] = {
                "path": "", "mode": "elements", "atoms": symbols, "events": [], "stems": stems,
            }
        else:
            with redirect_stdout(io.StringIO()):
                path, _, metadata = generate_wav(request, temp_dir)
            result = {"path": path.name, **metadata, "stems": stems}

        files = {path.name: file_hash(path) for path in temp_dir.glob("*.wav")}
        metadata_path = temp_dir / "metadata.json"
        metadata_path.write_text(
            json.dumps({"request": request, "result": result, "files": files}, ensure_ascii=False),
            encoding="utf-8",
        )
        directory.mkdir(parents=True, exist_ok=True)
        for path in temp_dir.glob("*.wav"):
            os.replace(path, directory / path.name)
        os.replace(metadata_path, directory / "metadata.json")

    cached = load_cached(directory, request)
    if cached is None:
        raise ValueError("Generirani WAV ili metapodaci nisu valjani.")
    cached["cached"] = False
    return cached


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--kind", choices=("molecule", "elements"), required=True)
    parser.add_argument("--mode", choices=("faithful", "melody"), default="melody")
    parser.add_argument("--file-name")
    parser.add_argument("--symbols", default="")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    request: dict[str, object] = {"kind": args.kind}
    if args.kind == "molecule":
        request.update({"mode": args.mode, "file_name": args.file_name})
    else:
        request["symbols"] = sorted(symbol for symbol in args.symbols.split(",") if symbol)
    print(json.dumps(render(request, force=args.force), ensure_ascii=False))


if __name__ == "__main__":
    main()
