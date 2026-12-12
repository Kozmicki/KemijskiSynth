import math
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python"))
from peak_detector import analyze_points
from spectrum_parser import parse_jcamp
import download_spectra


# Testovi pokrivaju pretvorbu osi, normalizaciju signala i dosljednost s uključenim NIST primjerima.
class SpectrumTests(unittest.TestCase):
    def parse(self, content):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "test.jdx"
            path.write_text(content, encoding="latin-1")
            return parse_jcamp(path)

    def test_acetone_real_nist_data(self):
        result = parse_jcamp(ROOT / "spectra" / "aceton.jdx")
        self.assertEqual(result["title"], "DIMETHYL KETONE")
        self.assertEqual(result["formula"], "C3H6O")
        self.assertEqual(len(result["points"]), 2739)
        self.assertAlmostEqual(result["points"][0][0], 10000 / 15, delta=0.1)
        peaks, bins = analyze_points(result["points"], fractional=True)
        self.assertGreater(len(peaks), 0)
        self.assertEqual(len(bins), 36)

    def test_micrometers_factors_and_transmittance(self):
        data = self.parse(
            "##TITLE=Example\n##XUNITS=MICROMETERS\n##YUNITS=TRANSMITTANCE\n"
            "##XFACTOR=2\n##YFACTOR=0.1\n##DELTAX=1\n##FIRSTX=2\n##NPOINTS=3\n"
            "##XYDATA=(X++(Y..Y))\n1 2 4 8\n##END=\n"
        )
        self.assertEqual([round(x) for x, _ in data["points"]], [2500, 3333, 5000])
        self.assertAlmostEqual(data["points"][-1][1], 0.8)
        self.assertAlmostEqual(data["points"][0][1], 0.2)

    def test_peak_table_and_percentage(self):
        data = self.parse(
            "##TITLE=Peaks\n##XUNITS=1/CM\n##YUNITS=% TRANSMITTANCE\n"
            "##XFACTOR=2\n##YFACTOR=10\n##NPOINTS=2\n"
            "##PEAK TABLE=(XY..XY)\n500,2; 750,8\n##END=\n"
        )
        self.assertEqual(data["points"][0][0], 1000)
        self.assertAlmostEqual(data["points"][0][1], 0.8)
        peaks, bins = analyze_points(data["points"], discrete=True, fractional=True)
        self.assertEqual(len(peaks), 2)
        self.assertEqual(bins, [])

    def test_first_last_infer_delta(self):
        data = self.parse(
            "##TITLE=Example\n##XUNITS=CM-1\n##YUNITS=ABSORBANCE\n"
            "##FIRSTX=100\n##LASTX=104\n##NPOINTS=3\n"
            "##XYDATA=(X++(Y..Y))\n100 0.2 0.8 0.4\n##END=\n"
        )
        self.assertEqual([x for x, _ in data["points"]], [100, 102, 104])

    def test_background_includes_last_point_and_preserves_signal_mean(self):
        points = [(float(index + 1), 0.2) for index in range(36)]
        _, bins = analyze_points(points, fractional=True)
        self.assertEqual(len(bins), 36)
        self.assertTrue(math.isclose(bins[-1]["wavenumber"], 36))
        self.assertTrue(all(math.isclose(bin["strength"], 0.2) for bin in bins))
        _, sparse_bins = analyze_points([(1.0, 0.2), (36.0, 0.8)], fractional=True)
        self.assertEqual(len(sparse_bins), 36)
        self.assertEqual(sparse_bins[1]["strength"], 0)
        self.assertAlmostEqual(sparse_bins[-1]["strength"], 0.8)

    def test_unsupported_compression_and_units_do_not_create_false_data(self):
        with self.assertRaisesRegex(ValueError, "compressed"):
            self.parse(
                "##XUNITS=1/CM\n##YUNITS=TRANSMITTANCE\n##DELTAX=1\n"
                "##XYDATA=(X++(Y..Y))\n100 A12\n##END=\n"
            )
        data = self.parse(
            "##XUNITS=1/CM\n##YUNITS=UNKNOWN\n##DELTAX=1\n"
            "##XYDATA=(X++(Y..Y))\n100 0.2 0.8\n##END=\n"
        )
        self.assertFalse(data["playable"])
        self.assertTrue(data["warning"])

    def test_all_bundled_nist_spectra(self):
        spectra = sorted((ROOT / "spectra").glob("*.jdx"))
        self.assertEqual(len(spectra), 18)
        for path in spectra:
            with self.subTest(path=path.name):
                result = parse_jcamp(path)
                self.assertTrue(result["playable"])
                self.assertGreater(len(result["points"]), 100)

    def test_downloader_preserves_legacy_metadata_and_english_attribution(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / "aceton.jdx").write_bytes((ROOT / "spectra" / "aceton.jdx").read_bytes())
            manifest = directory / "manifest.json"
            manifest.write_text(json.dumps([{
                "name": "Aceton", "file_name": "aceton.jdx", "cas_number": "67-64-1",
                "record_url": "https://example.test/record", "spectrum_url": "https://example.test/spectrum",
            }]))
            with patch.object(download_spectra, "SPECTRA_DIR", directory), \
                 patch.object(download_spectra, "MANIFEST_PATH", manifest):
                entry, _, _ = download_spectra.process_molecule(
                    download_spectra.MOLECULES[0], download_spectra.load_previous_manifest()
                )
                self.assertEqual(entry["name"], "Acetone")
                self.assertEqual(entry["cas_number"], "67-64-1")
                self.assertEqual(entry["spectrum_url"], "https://example.test/spectrum")
                download_spectra.write_readme([entry])
                readme = (directory / "README.md").read_text()
                self.assertIn("NIST permits copying", readme)
                self.assertIn("Acetone", readme)


if __name__ == "__main__":
    unittest.main()
