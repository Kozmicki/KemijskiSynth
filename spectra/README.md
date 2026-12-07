# NIST IR spectra

The spectra are original JCAMP-DX files downloaded from the NIST Chemistry WebBook. The script does not generate or modify their contents.

NIST permits copying and distributing its data with explicit attribution. See the [NIST data license terms](https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications); links to the original records are listed with each spectrum below. NIST does not endorse this project.

## Available spectra

- Acetone (C3H6O, CAS 67-64-1): `aceton.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetone&Units=SI)
- Ethanol (C2H6O, CAS 64-17-5): `etanol.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=ethanol&Units=SI)
- Dimethyl ether (C2H6O, CAS 115-10-6): `dimetil_eter.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=dimethyl+ether&Units=SI)
- Acetic acid (C2H4O2, CAS 64-19-7): `octena_kiselina.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetic+acid&Units=SI)
- Methanol (CH4O, CAS 67-56-1): `metanol.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=methanol&Units=SI)
- Formaldehyde (CH2O, CAS 50-00-0): `formaldehid.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=formaldehyde&Units=SI)
- Acetaldehyde (C2H4O, CAS 75-07-0): `acetaldehid.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetaldehyde&Units=SI)
- Benzene (C6H6, CAS 71-43-2): `benzen.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=benzene&Units=SI)
- Toluene (C7H8, CAS 108-88-3): `toluen.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=toluene&Units=SI)
- Water (H2O, CAS 7732-18-5): `voda.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=water&Units=SI)
- Ammonia (NH3, CAS 7664-41-7): `amonijak.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=ammonia&Units=SI)
- Methane (CH4, CAS 74-82-8): `metan.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=methane&Units=SI)
- Ethene (C2H4, CAS 74-85-1): `eten.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=ethylene&Units=SI)
- Ethyne (C2H2, CAS 74-86-2): `etin.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=acetylene&Units=SI)
- Carbon dioxide (CO2, CAS 124-38-9): `ugljikov_dioksid.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=carbon+dioxide&Units=SI)
- Carbon monoxide (CO, CAS 630-08-0): `ugljikov_monoksid.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=carbon+monoxide&Units=SI)
- Sulfur dioxide (SO2, CAS 7446-09-5): `sumporov_dioksid.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=sulfur+dioxide&Units=SI)
- Cyclohexane (C6H12, CAS 110-82-7): `cikloheksan.jdx` — [NIST record](https://webbook.nist.gov/cgi/cbook.cgi?Name=cyclohexane&Units=SI)

## Unavailable spectra

- Nitrogen dioxide (NO2, CAS 10102-44-0): NIST record found, but it does not list an IR spectrum.
- Glucose (C6H12O6, CAS 50-99-7): NIST record found, but it does not list an IR spectrum.

## Download errors

- None.

## Downloading again

Run `python3 download_spectra.py`. Existing valid files are skipped; invalid files are downloaded again.

## Legacy native application

On macOS, run `./run_native_synth.command` from the project folder or double-click it to open the separate SwiftUI desktop application; it requires a Swift compiler and `python3`. Select a molecule and melody or faithful mode, or click atoms in the periodic table. The play/load control reuses valid cached audio and metadata even after the application closes, or generates audio if none exists. The first playback after an upgrade must generate a new file because earlier WAVs lack the required metadata or separate atomic layers. The regenerate control forces a new file. The cache is in `generated_audio/native_cache`; older WAV files remain untouched.

Melodies loop at 0–300 BPM (0 pauses the melody). Stop silences all sounds and prevents automatic playback if generation is in progress. Use the individual atom button in the current playback section to hear one atom; restarting restores all selected atoms. Multiple atoms are separate layers at a uniform safe level; very high atomic frequencies are shifted down by octaves into the audible range.

The native AudioEngine processes all sources live with low-pass, high-pass, band-pass and notch filtering, LFO, transposition, ADSR, distortion, chorus, phaser, delay, reverb and trance gate. Delay can sync to BPM (up to 2 s), and the gate follows BPM for all sources. Phaser approximates moving notch filters; gate is controlled by periodic updates rather than a separate analog device. Processing is heard during playback but not written to WAV. IR peak-to-element assignments are approximate, not measurements of individual atoms.
