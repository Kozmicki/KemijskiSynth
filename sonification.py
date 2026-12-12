"""Musical arrangement of measured IR peaks, separate from the faithful mode."""

from __future__ import annotations

import math
from pathlib import Path
import struct
import wave

import kemijski_synth as synth


# Melodijski sloj preslikava mjereni vrh u pentatonsku notu i bilježi okvirnu dodjelu molekularnoj vezi.
MAJOR_PENTATONIC = (0, 2, 4, 7, 9)
BASE_BPM = 112


def _nearest_scale_note(frequency: float, root: int) -> tuple[float, int, str]:
    midi_pitch = 69 + 12 * math.log2(frequency / 440.0)
    pitch_classes = {(root + interval) % 12 for interval in MAJOR_PENTATONIC}
    notes = [
        note
        for note in range(55, 85)
        if note % 12 in pitch_classes
    ]
    selected = min(notes, key=lambda note: abs(note - midi_pitch))
    names = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
    note_name = f"{names[selected % 12]}{selected // 12 - 1}"
    return 440.0 * 2 ** ((selected - 69) / 12), selected, note_name


def _peak_assignment(
    wavenumber: float, atoms: list[str]
) -> tuple[str, list[str]]:
    symbols = set(atoms)
    if 2800 <= wavenumber <= 3200 and {"C", "H"} <= symbols:
        return "moguće istezanje C–H", ["C", "H"]
    if 3200 < wavenumber <= 3800:
        if {"O", "H"} <= symbols:
            return "moguće istezanje O–H", ["H", "O"]
        if {"N", "H"} <= symbols:
            return "moguće istezanje N–H", ["H", "N"]
    if 2100 <= wavenumber <= 2500:
        if {"C", "O"} <= symbols:
            return "područje istezanja C–O / CO₂", ["C", "O"]
        if {"C", "N"} <= symbols:
            return "moguće istezanje C≡N", ["C", "N"]
        if "C" in symbols:
            return "moguće istezanje C≡C", ["C"]
    if 1500 <= wavenumber <= 1800:
        if {"O", "H"} <= symbols and "C" not in symbols:
            return "moguće savijanje H–O–H", ["H", "O"]
        if {"C", "O"} <= symbols:
            return "moguća vibracija C/O; veza nije jednoznačna", ["C", "O"]
        if "C" in symbols:
            return "moguća C=C / prstenasta vibracija", ["C"]
    return "molekulski fingerprint; nema jedinstvene dodjele atomu", sorted(symbols)


def _add_note(
    left: list[float],
    right: list[float],
    start: int,
    end: int,
    frequency: float,
    amplitude: float,
    pan: float,
    sample_rate: int,
) -> None:
    left_gain, right_gain = synth.pan_values(pan)
    note_length = end - start
    attack = max(1, min(int(sample_rate * 0.025), note_length // 3))
    release = max(1, min(int(sample_rate * 0.12), note_length // 3))
    angular_step = 2 * math.pi * frequency / sample_rate

    for offset in range(note_length):
        envelope = min(
            1.0,
            (offset + 1) / attack,
            (note_length - offset) / release,
        )
        phase = angular_step * offset
        sample = (math.sin(phase) + 0.12 * math.sin(phase * 2))
        sample *= amplitude * envelope
        position = start + offset
        left[position] += sample * left_gain
        right[position] += sample * right_gain


def generate_melody(
    atoms: list[str],
    peaks: list[tuple[float, float]],
    output_path: Path,
) -> list[dict[str, object]]:
    if not peaks:
        raise ValueError("Spektar nema prepoznatih IR vrhova za melodiju.")

    sample_rate = synth.SAMPLE_RATE
    beat = 60.0 / BASE_BPM
    gap = beat * 0.12
    ordered_peaks = sorted(peaks, key=lambda peak: peak[0])
    note_durations = [
        beat * (
            0.55
            + 0.45 * math.sqrt(max(0.0, min(1.0, intensity)))
        )
        for _, intensity in ordered_peaks
    ]
    duration = sum(note_durations) + gap * (len(ordered_peaks) - 1)
    total_samples = int(round(duration * sample_rate))
    left = [0.0] * total_samples
    right = [0.0] * total_samples

    root = sum(synth.ATOMIC_NUMBER[symbol] for symbol in atoms) % 12
    root_frequency = 440.0 * 2 ** ((45 + root - 69) / 12)
    fifth_frequency = root_frequency * 2 ** (7 / 12)
    _add_note(left, right, 0, total_samples, root_frequency, 0.055, -0.2, sample_rate)
    _add_note(left, right, 0, total_samples, fifth_frequency, 0.035, 0.2, sample_rate)

    events: list[dict[str, object]] = []
    elapsed = 0.0
    for index, ((wavenumber, intensity), note_duration) in enumerate(
        zip(ordered_peaks, note_durations)
    ):
        start = int(round(elapsed * sample_rate))
        end = min(
            total_samples,
            int(round((elapsed + note_duration) * sample_rate)),
        )
        pitch, _, note_name = _nearest_scale_note(
            synth.ir_frequency(wavenumber), root
        )
        amplitude = 0.16 + 0.24 * math.sqrt(max(0.0, min(1.0, intensity)))
        pan = ((index % 5) - 2) / 5
        _add_note(
            left,
            right,
            start,
            end,
            pitch,
            amplitude,
            pan,
            sample_rate,
        )
        assignment, involved_atoms = _peak_assignment(wavenumber, atoms)
        events.append(
            {
                "start": round(elapsed, 4),
                "duration": round((end - start) / sample_rate, 4),
                "note": note_name,
                "wavenumber": round(wavenumber, 1),
                "intensity": round(intensity, 3),
                "assignment": assignment,
                "elements": involved_atoms,
            }
        )
        elapsed += note_duration + gap

    peak_level = max(max(map(abs, left)), max(map(abs, right)))
    if peak_level == 0:
        raise ValueError("Generirana melodija je prazna.")
    gain = 0.92 / peak_level

    frames = bytearray(total_samples * 4)
    for index, (left_sample, right_sample) in enumerate(zip(left, right)):
        left_value = int(max(-1, min(1, left_sample * gain)) * 32767)
        right_value = int(max(-1, min(1, right_sample * gain)) * 32767)
        struct.pack_into("<hh", frames, index * 4, left_value, right_value)

    with wave.open(str(output_path), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(frames)
    return events
