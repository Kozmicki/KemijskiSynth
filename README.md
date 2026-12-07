# Chem Music Studio live

A desktop application for sonifying chemical elements, molecular formulas and measured IR spectra. The older Python, web and Swift applications remain separate.

## Getting started

Install Node.js 22.12 or newer (the current LTS is recommended), npm and Python 3. The application looks for `python3` on macOS and Linux and `python` on Windows; choose another executable in Settings if necessary. Spectrum analysis uses the Python standard library.

```bash
npm install
npm run dev
```

The first install downloads Electron.

## Using the studio

Enter a molecular formula, including nested parentheses, or click elements in the periodic table to add and preview atoms. Select or import a JCAMP spectrum in the library. Mix Engine controls the three independent atomic, IR peak and IR background layers, including volume, pan and solo. The transport provides Play, Pause, Stop, master, mute, high/mid/low EQ, a live output spectrum display and WAV export. The master defaults to 100%; existing projects retain their saved level. Pause stops the sound; Play restarts the layers.

Projects are JSON files containing the formula, spectrum identifier and settings, not the audio or the imported spectrum itself. Older projects remain compatible. To transfer a project, import the same custom `.jdx` file on the destination computer. WAV export is stereo, 44.1 kHz, 16-bit. Set the duration of simultaneous layers in Settings.

Atomic frequencies are assigned as `261.625565 × 2^((Z−1)/12)` Hz and IR peak frequencies as `29979245800 × wavenumber / 2^37` Hz. Each atom has a separate oscillator. The limits are 128 atomic, 16 peak and 36 background voices. Frequencies exceeding the audio device's Nyquist limit are reported rather than silently changed; disable the layer or change the composition.

**Melody** plays audible IR peaks in wavenumber order, or the formula's atoms if the peaks are unavailable or inaudible under the enabled and solo settings. Stop and press Play again to change its source. Other audible layers play simultaneously. Notes are mapped by octave and quantized to C minor (C3–C5): this is a musical interpretation, not a physical measurement. IR peaks cannot reliably be assigned to individual atoms. The melody loops at 0–300 BPM, two notes per beat; at 0 BPM its steps stop. A melody WAV contains one complete loop, requires BPM above zero and cannot exceed 60 seconds.

The **Acid preset** selects melody mode, a sawtooth, resonant low-pass and distortion, and solos the melody source. Its filter envelope, accent and slide trigger per melody note; enable the filter to hear its envelope. Effects are included in WAV export.

**Bass sequencer** offers 32 steps with notes, rests, accent and slide, plus rhythm patterns of 8, 16, 24 or 32 steps. VCO, sub, noise, LFO, portamento, a separate VCF envelope, filter, three-band EQ and effects work live and in WAV exports. TB-303-inspired and Mother-32-inspired presets are software interpretations, not exact analog replicas.

## Modular rack and cable patterns

The modular patchbay places jacks alongside the controls for VCO, SUB, NOISE, LFO, sequencer, ADSR, filter, VCA, EQ, effects, output and Mix Engine layers. Double-click any knob to reset it. Drag an output to a compatible input, or click the output then the input; click a cable in the list to remove it. Select VCO, molecule or both as the source. Molecular layer outputs include their own volume and pan; `MOLECULE All layers out` supplies the sum.

The rack also has VCO 2, LFO 2 and 3, and VCF 2 and 3. VCO 2 can be patched to the mixer and driven by the sequencer; the extra filters can be used individually or chained. Their cutoff and resonance accept LFO or ADSR CV. LFO 2 and 3 can also modulate the existing supported destinations. Enable an LFO and set its depth above zero to hear it.

The 16-step drum sequencer has kick, snare, closed hi-hat and open hi-hat tracks, an audio output and a gate output for each track. Patch its audio to OUTPUT to hear drums independently of the bass sequencer, or use one drum gate to trigger ADSR. Drum steps and module settings are stored in projects. Tempo sits below the effects; both sequencers follow it.

Choose a built-in **Patch pattern**, **Randomize cables**, or save and load a cable pattern as a dedicated JSON file. These actions change **only cables**, never the source, knobs, effects, layers or sequencer. Duplicate built-in cable arrangements are shown once. Select a suitable source and enable the required layers, LFO or effects yourself; a connected but disabled module cannot produce modulation. Random patterns provide a valid audio route, gate and, for VCO sources, pitch connection, but cannot make muted or disabled sources audible. Changing cables during playback stops it; press Play again. Projects also continue to save the complete patch and source.

Bass playback and export require an audio path to OUTPUT, SEQ GATE (or an active drum gate) to ADSR and, when VCO is selected, SEQ PITCH to VCO or VCO 2. A connected active drum audio output can play by itself. LFO and ADSR CV can target filter cutoff and resonance, VCA and master levels, the EQ bands and crossovers, distortion input drive and mix, chorus and phaser rate and mix, delay time/feedback/mix, reverb room/mix and gate depth. ADSR CV can also modulate LFO rate and its own ADSR parameters; LFO can target VCO pitch. ADSR self-modulation samples the previous envelope at note onset; the first note has no previous envelope. Modulation strength is fixed per destination rather than per cable, and LFO depth affects LFO modulation. Disabled effects remain disabled. Synced delay CV varies time around the synced value. Distortion drive CV changes the signal level before distortion, not its curve.

Tempo, LFO depth and the extra LFO rates, chorus depth, VCO tuning and levels, molecular layer volume and pan, and other controls not listed above do not yet have CV inputs. LFO cannot currently modulate ADSR parameters or its own rate. This is software routing and DSP, not a physical analog Eurorack model.

Shortcuts: **Ctrl/Cmd+S** save, **Ctrl/Cmd+O** open, **Ctrl/Cmd+N** new project, **Ctrl/Cmd+F** toggle fullscreen. Fullscreen is also available in the header. The internal application identity and user-data location remain unchanged by the display-name change.

## Data and limitations

The [spectrum library](spectra/README.md) contains 18 measured NIST Chemistry WebBook spectra; sources and availability are recorded in the [manifest](spectra/manifest.json). Element data comes from PubChem via `periodic-table-data`. Representative isotope masses are not standard atomic weights.

The Python parser supports uncompressed `XYDATA=(X++(Y..Y))` and `PEAK TABLE`, factors, DELTAX and point counts. Micrometers are converted to cm⁻¹, transmittance to 1−T, and percentage transmittance to fractions first. Small out-of-range measurements remain displayed with a warning; audio strength is bounded to 0–1. Absorbance and supported absorption coefficients are normalized for audio. Background bands without measurements are silent, not fabricated. Unknown Y units are displayed without sonification. Compressed SQZ/DIF/DUP are unsupported and reported as errors. Peak tables do not represent complete spectra and have no background layer.

## Testing and packaging

```bash
npm test
npm run test:desktop
npm run build
npm run dist
```

The desktop test runs Electron with a temporary Vite server on port 5173. Packaging targets the current OS; other platforms need their own tools and testing. Python is not bundled: install Python 3 or select it in Settings. `resources/python-runtime` allows a runtime to be added later. Builds without an Apple Developer certificate are unsigned and not notarized, so macOS may block them. React components use `.js` files with JSX handled by Vite.

## License

Source code is licensed under the [MIT license](LICENSE). Included IR spectra are NIST Chemistry WebBook data, not part of the MIT license. NIST permits distribution with explicit attribution; individual sources are listed in [spectra/README.md](spectra/README.md). NIST does not endorse this project.
