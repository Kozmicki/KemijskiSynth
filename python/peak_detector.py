"""Peak selection and 36-bin analysis for audio layers."""

from __future__ import annotations

import bisect
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import kemijski_synth as synth


def analyze_points(
    points: list[tuple[float, float]], *, discrete: bool = False, fractional: bool = False
) -> tuple[list[dict[str, float]], list[dict[str, float]]]:
    # Na peak-tablicama jačina dolazi iz izravnih mjernih vrijednosti; za XYDATA se koriste lokalni vrhovi.
    if not points:
        return [], []
    low = min(y for _, y in points)
    high = max(y for _, y in points)
    normalized = [(x, (y - low) / (high - low) if high != low else 0.0) for x, y in points]
    scale = 1.0 if fractional else max(high, 1e-30)
    strengths = [min(1.0, max(0.0, y / scale)) for _, y in points]
    xs = [x for x, _ in points]
    peaks = []
    candidates = (
        sorted(sorted(normalized, key=lambda point: point[1], reverse=True)[:16])
        if discrete else synth.find_peaks(normalized)
    )
    for x, _ in candidates:
        index = bisect.bisect_left(xs, x)
        if strengths[index] > 0:
            peaks.append({"wavenumber": x, "intensity": points[index][1], "strength": strengths[index]})

    if discrete:
        return peaks, []
    first, last = points[0][0], points[-1][0]
    if first == last:
        return peaks, []
    buckets: list[list[tuple[float, float]]] = [[] for _ in range(36)]
    for (x, _), intensity in zip(points, strengths):
        index = min(35, int((x - first) / (last - first) * 36))
        buckets[index].append((x, intensity))
    background = []
    for index, bucket in enumerate(buckets):
        if bucket:
            background.append({
                "wavenumber": sum(x for x, _ in bucket) / len(bucket),
                "strength": sum(y for _, y in bucket) / len(bucket),
            })
        else:
            background.append({
                "wavenumber": first + (index + 0.5) * (last - first) / 36,
                "strength": 0.0,
            })
    return peaks, background
