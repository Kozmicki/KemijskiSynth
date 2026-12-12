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

The **Acid preset** selects melody mode, a sawtooth, resonant low-pass and distortion, and solos the melody source. In Eurorack mode it keeps the current mode, sources and cables instead. Its filter envelope, accent and slide trigger per note; enable the filter to hear its envelope. Effects are included in WAV export.

**Bass sequencer** offers 32 steps with notes, rests, accent and slide, plus rhythm patterns of 8, 16, 24 or 32 steps. Its Play/Stop button can run independently in Eurorack mode; both sequencers follow the master tempo. In standalone sequencer mode it controls the main transport. VCO, sub, noise, LFO, portamento, a separate VCF envelope, filter, three-band EQ and effects work live and in WAV exports. TB-303-inspired and Mother-32-inspired presets are software interpretations, not exact analog replicas.

## Modular rack and cable patterns

The modular patchbay places jacks at the bottom of their modules for VCO, SUB, NOISE, LFO, sequencer, ADSR, filters, VCAs, EQ, effects, output and Mix Engine layers. Gate is green like the Atomic layer, CV is purple like IR peaks, and audio is orange like IR background; each cable and compatible jack share the same color. Double-click any knob to reset it. Drag an output to a compatible input, or click the output then the input; click a cable to disconnect it. Cables are also keyboard-focusable and can be removed with Enter or Space. Select VCO, molecule or both as the source. Molecular layer outputs include their own volume and pan; `MOLECULE All layers out` supplies the sum.

Each play mode shows its available modules in a rack; only Eurorack exposes patch cables and modular-only modules. Hover over or focus the **i** beside a module's Move handle to read its description. Drag a **Move** handle onto a module to place it in that module's row. Drop in the gap between rows to create a row there, or below the rack to append one. If a row cannot fit all its modules at the current width, the remaining modules wrap to another row. The handle's Left/Right keys reorder modules within their row; Up/Down moves a module between rows, and Down from the last row creates one. Row assignments are saved for the application, independently of projects; **Reset layout** restores the default rows. Modules in each row share the height of the tallest module. Use the module zoom buttons to resize the rack without changing the rest of the interface. The rack reflows with the available width, and the mixer channels resize and stay centered within their module. Moving modules does not change their settings or cables.

The rack also has VCO 2, LFO 2 and 3, and VCF 2 and 3. VCO 2 can be patched to the mixer and driven by the sequencer; the extra filters can be used individually or chained. Their cutoff and resonance accept LFO or ADSR CV. LFO 2 and 3 can also modulate the existing supported destinations. Enable an LFO and set its depth above zero to hear it.

The 16-step drum sequencer has kick, snare, closed hi-hat and open hi-hat tracks. Each has a volume control, CV input, audio output and gate output; the combined drum output remains available. Its Play/Stop control follows the master tempo, with the current step highlighted across all rows. Stopping the main transport also stops drums; stopping drums alone leaves the main transport playing. The Accent row applies to every drum hit on that step; Accent volume sets its level relative to a normal hit from 0% to 200% (default 150%). Accent gate in accepts the master clock, bass sequencer gate or a drum gate and adds accents while that gate is active. Accent gate out sends a pulse on each programmed or externally accented step, even without a drum hit; it can trigger ADSR. Both operate only while drums are playing. Choose a drum preset or save and load drum patterns as JSON, including accents and their volume. Older patterns load with accents off. Drum volumes default to 100%, and tempo defaults to 150 BPM. Drum steps, accents and levels are stored in projects.

Both sequencers have master gate inputs and outputs. A connected input permits a step only when its source gate is active at that step; the clock continues advancing through blocked steps. Bass notes release when the input gate ends; drum hits retain their normal decay. Either input accepts the master clock or the other sequencer's master gate. The bass output pulses on enabled notes; the drum output pulses when at least one track hits, and can trigger ADSR or drum Accent. Connecting both sequencers' gate outputs to each other's inputs at once is rejected as a feedback loop. With no input cable, each sequencer runs normally. Main transport Play also starts bass; main Stop stops both sequencers, while their own Stop buttons leave the other running. WAV export renders the configured patterns independently of the live Play/Stop buttons.

Every 8-channel mixer channel has an audio input, gain, level fader, pan, CV inputs and a live level meter. The master has gain, level, pan, CV inputs and a meter. Connect its output to the rest of the rack or directly to OUTPUT. Older projects with the original mixer input continue to work. Earlier 16-channel projects migrate if channels 9–16 are unused; projects using those channels are explicitly rejected to avoid losing saved routing.

The modular rack includes three single-channel VCAs and a four-channel VCA mixer. The two added VCAs have audio in/out, level and CV inputs. The VCA mixer has four independent audio inputs, level/CV controls and a summed output.

Choose a built-in **Patch pattern**, **Randomize cables**, or save and load a cable pattern as a dedicated JSON file. Click a drawn cable to disconnect it. Cable actions change **only cables**, never the source, knobs, effects, layers or sequencer. **Randomize knobs** leaves cables, switches, sequencer patterns, tempo, drum volumes, the 8-channel mixer, audio layers, master volume and master EQ bands unchanged. Other knobs are randomized when the app launches in Eurorack mode and when creating a new Eurorack project. Duplicate built-in cable arrangements are shown once. The app and new projects default to Eurorack mode and **VCO + molecule**. New and randomized cables route the selected molecular layers and VCO through the VCA mixer, ADSR and filter to mixer channel 1, bass sequencer audio to channel 2, and drums to channel 3. The 8-channel mixer feeds OUTPUT; EQ and effects process the combined output after the mixer. Optional filters and modulation are randomized. Source selection still determines which sources sound, and disabled filters are bypassed. Selecting another patch pattern replaces this routing; existing projects retain their saved cables. Select the required layers, LFO or effects yourself; a connected but disabled module cannot produce modulation. Changing cables during playback stops it; press Play again.

The separate bass sequencer audio and drum outputs need an audio path to OUTPUT; either can play without a VCO envelope route. The bass audio voice follows the sequencer's slide and portamento settings. For a gated VCO path, connect a SEQ gate, master clock or active drum gate to ADSR and SEQ PITCH to the VCO or VCO 2. The rack's knob and mixer fader controls have CV inputs, including oscillator tuning, LFO rate/depth, envelopes, tempo, molecular layers, filters, effects, mixer and drum levels. LFO and ADSR outputs can modulate these destinations; strength is fixed per destination rather than per cable. Disabled effects and sources remain disabled, and LFO depth affects its modulation. Pulse-width modulation is audible with pulse waveforms. Distortion drive CV interpolates distortion curves; synced delay CV varies time around the synced value.

While a CV input is connected, its knob or fader is locked and shows the effective value from the running audio graph; envelope, tempo, accent and slide values update when the corresponding event is triggered. A connected but inactive source produces no modulation. Before playback, controls show their stored base values. Disconnect the cable to restore manual control and the unchanged base value. Randomizing knobs skips CV-controlled parameters. The transport's master and EQ controls follow the same CV locks as their rack counterparts.

Master clock has a gate output that pulses at every sixteenth note and can trigger ADSR. Envelope times, portamento, acid controls and tempo are sampled at note or 16th-note events rather than continuously. Envelope self-modulation uses the preceding envelope; the first note has no preceding envelope. Event-sampled LFO phase is approximated in 10 ms increments, and LFO feedback uses a short delay. A melody WAV uses the base BPM to determine its length, so tempo CV can make the rendered cycle shorter or longer than the export. This is software routing and DSP, not a physical analog Eurorack model.

Use **Space** to play/stop, **+ / −** to adjust master volume, **Ctrl/Cmd+S** to save, **Ctrl/Cmd+O** to open, **Ctrl/Cmd+N** for a new project, **Ctrl/Cmd+E** to export WAV, **Ctrl/Cmd+F** to toggle fullscreen and **Ctrl/Cmd+Up/Down** to navigate pages. Text fields and controls retain their normal Space and volume-key behavior. The File menu includes all navigation pages and file actions. Settings can choose the default new-project mode (Eurorack by default) and master-volume keyboard step.

The molecule editor stores a user-defined molecule name as well as its formula. New projects start with Water (H2O).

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
