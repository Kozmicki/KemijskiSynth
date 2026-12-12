import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import wave

import native_audio_bridge as bridge


# Testovi provjeravaju cache metapodatke i da je obrada vrlo visokih atomskih frekvencija još čujna.
class NativeCacheTests(unittest.TestCase):
    def test_atom_layers_are_cached_repaired_and_forced(self):
        request = {"kind": "elements", "symbols": ["H", "O"]}
        with tempfile.TemporaryDirectory() as temporary:
            with patch.object(bridge, "CACHE_DIR", Path(temporary)):
                with patch.object(bridge.synth, "DURATION", 0.02):
                    first = bridge.render(request)
                    self.assertFalse(first["cached"])
                    self.assertEqual(set(first["stems"]), {"H", "O"})
                    for path in first["stems"].values():
                        with wave.open(path, "rb") as audio:
                            self.assertEqual(audio.getnchannels(), 2)
                            self.assertGreater(audio.getnframes(), 0)
                    with patch.object(bridge, "render_atom", side_effect=AssertionError("rendered")):
                        self.assertTrue(bridge.render(request)["cached"])
                    Path(first["stems"]["H"]).write_bytes(b"corrupt")
                    self.assertFalse(bridge.render(request)["cached"])
                    self.assertFalse(bridge.render(request, force=True)["cached"])

    def test_molecule_cache_preserves_melody_metadata(self):
        request = {"kind": "molecule", "mode": "melody", "file_name": "voda.jdx"}
        events = [{"start": 0.0, "note": "C4", "elements": ["H", "O"]}]

        def fake_generate(_request, output_dir):
            path = output_dir / "voda_melodija.wav"
            with wave.open(str(path), "wb") as audio:
                audio.setnchannels(2)
                audio.setsampwidth(2)
                audio.setframerate(44100)
                audio.writeframes(b"\x01\x00\x02\x00")
            return path, path.name, {"mode": "melody", "atoms": ["H", "O"], "events": events}

        with tempfile.TemporaryDirectory() as temporary:
            with patch.object(bridge, "CACHE_DIR", Path(temporary)):
                with patch.object(bridge, "generate_wav", side_effect=fake_generate) as generate:
                    first = bridge.render(request)
                    second = bridge.render(request)
                    self.assertFalse(first["cached"])
                    self.assertTrue(second["cached"])
                    self.assertEqual(second["events"], events)
                    self.assertEqual(second["path"], first["path"])
                    self.assertEqual(generate.call_count, 1)

    def test_high_atomic_number_has_audible_data(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "Og.wav"
            with patch.object(bridge.synth, "DURATION", 0.02):
                bridge.render_atom("Og", 0, 1, path)
            with wave.open(str(path), "rb") as audio:
                self.assertTrue(any(audio.readframes(audio.getnframes())))

    def test_invalid_atom_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch.object(bridge, "CACHE_DIR", Path(temporary)):
                with self.assertRaisesRegex(ValueError, "valjanih elemenata"):
                    bridge.render({"kind": "elements", "symbols": ["not-an-element"]})


if __name__ == "__main__":
    unittest.main()
