#!/usr/bin/env python3
"""JSON-only command line boundary for Electron spectrum analysis."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from peak_detector import analyze_points
from spectrum_parser import parse_jcamp


# Ovo sučelje ispisuje rezultate kao JSON, a pogreške šalje zasebno kako bi ih Electron mogao razlikovati.
def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("spectrum", type=Path)
    args = parser.parse_args()
    try:
        result = parse_jcamp(args.spectrum)
        if result["playable"]:
            peaks, background = analyze_points(
                result["points"],
                discrete=result["section"] == "PEAK TABLE",
                fractional=result["fractionalSignal"],
            )
        else:
            peaks, background = [], []
        result["peaks"] = peaks
        result["background"] = background
        print(json.dumps(result, ensure_ascii=False, allow_nan=False))
        return 0
    except (OSError, ValueError, UnicodeError) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
