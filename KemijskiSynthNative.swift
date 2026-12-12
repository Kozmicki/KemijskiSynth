import AppKit
import AVFoundation
import Combine
import SwiftUI

// Model dekodira molekule iz kataloga; naziv datoteke služi kao stabilni SwiftUI identifikator.
struct Molecule: Decodable, Identifiable {
    let name: String
    let formula: String
    let fileName: String
    let status: String

    var id: String { fileName }
}

struct MelodyEvent: Decodable, Identifiable {
    let start: Double
    let duration: Double
    let note: String
    let wavenumber: Double
    let assignment: String
    let elements: [String]

    var id: Double { start }
}

struct RenderResult: Decodable {
    let path: String
    let mode: String
    let atoms: [String]
    let events: [MelodyEvent]
    let stems: [String: String]
    let cached: Bool
}

private enum PeriodicTable {
    static let periods: [[String]] = [
        ["H", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "He"],
        ["Li", "Be", "", "", "", "", "", "", "", "", "", "", "B", "C", "N", "O", "F", "Ne"],
        ["Na", "Mg", "", "", "", "", "", "", "", "", "", "", "Al", "Si", "P", "S", "Cl", "Ar"],
        ["K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr"],
        ["Rb", "Sr", "Y", "Zr", "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn", "Sb", "Te", "I", "Xe"],
        ["Cs", "Ba", "La", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg", "Tl", "Pb", "Bi", "Po", "At", "Rn"],
        ["Fr", "Ra", "Ac", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds", "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og"],
    ]
    static let lanthanides = ["Ce", "Pr", "Nd", "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb", "Lu"]
    static let actinides = ["Th", "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm", "Md", "No", "Lr"]
}

private enum BridgeError: LocalizedError {
    case message(String)

    var errorDescription: String? {
        switch self {
        case .message(let text): return text
        }
    }
}

// Objavljene promjene modela osvježavaju SwiftUI, dok isti objekt upravlja audio-engineom i nativnim bridgeom.
final class SynthModel: ObservableObject {
    @Published private(set) var molecules: [Molecule] = []
    @Published var selectedMoleculeID = ""
    @Published var sourceKind = "molecule"
    @Published var mode = "melody"
    @Published var selectedElements: Set<String> = []
    @Published private(set) var currentAtoms: Set<String> = []
    @Published private(set) var currentEvent: MelodyEvent?
    @Published private(set) var playbackMode = ""
    @Published private(set) var status = "Odaberite molekulu ili atome."
    @Published private(set) var isBusy = false
    @Published private(set) var isPlaying = false
    @Published var bpm = 112.0 {
        didSet { updateTempo() }
    }

    @Published var filterEnabled = true {
        didSet { updateAudioControls() }
    }
    @Published var filterType = "low" {
        didSet { updateAudioControls() }
    }
    @Published var cutoff = 9000.0 {
        didSet { updateAudioControls() }
    }
    @Published var resonance = 1.0 {
        didSet { updateAudioControls() }
    }
    @Published var lfoEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var lfoRate = 1.2 {
        didSet { updateAudioControls() }
    }
    @Published var lfoDepth = 0.35 {
        didSet { updateAudioControls() }
    }

    @Published var attack = 0.03 {
        didSet { updateAudioControls() }
    }
    @Published var decay = 0.18 {
        didSet { updateAudioControls() }
    }
    @Published var sustain = 0.8 {
        didSet { updateAudioControls() }
    }
    @Published var release = 0.25 {
        didSet { updateAudioControls() }
    }
    @Published var masterVolume = 0.8 {
        didSet { engine.mainMixerNode.outputVolume = Float(masterVolume) }
    }

    @Published var distortionEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var distortionMix = 35.0 {
        didSet { updateAudioControls() }
    }
    @Published var distortionDrive = -6.0 {
        didSet { updateAudioControls() }
    }
    @Published var distortionPreset = "speaker" {
        didSet {
            distortion.loadFactoryPreset(distortionPreset == "lofi" ? .drumsLoFi :
                distortionPreset == "funk" ? .multiDistortedFunk : .multiBrokenSpeaker)
            updateAudioControls()
        }
    }
    @Published var chorusEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var chorusMix = 18.0 {
        didSet { updateAudioControls() }
    }
    @Published var chorusRate = 0.8 {
        didSet { updateAudioControls() }
    }
    @Published var chorusDepth = 0.008 {
        didSet { updateAudioControls() }
    }
    @Published var chorusFeedback = 12.0 {
        didSet { updateAudioControls() }
    }
    @Published var phaserEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var phaserDepth = 0.7 {
        didSet { updateAudioControls() }
    }
    @Published var phaserRate = 1.2
    @Published var delayEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var delayMix = 25.0 {
        didSet { updateAudioControls() }
    }
    @Published var delayTime = 0.32 {
        didSet { updateAudioControls() }
    }
    @Published var delayFeedback = 30.0 {
        didSet { updateAudioControls() }
    }
    @Published var delaySync = false {
        didSet { updateAudioControls() }
    }
    @Published var delayDivision = 1.0 {
        didSet { updateAudioControls() }
    }
    @Published var reverbEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var reverbMix = 24.0 {
        didSet { updateAudioControls() }
    }
    @Published var reverbPreset = "hall" {
        didSet {
            reverb.loadFactoryPreset(reverbPreset == "room" ? .smallRoom :
                reverbPreset == "plate" ? .plate :
                reverbPreset == "cathedral" ? .cathedral : .mediumHall)
            updateAudioControls()
        }
    }
    @Published var gateEnabled = false {
        didSet { updateAudioControls() }
    }
    @Published var gateDivision = 2.0
    @Published var gateDuty = 0.5
    @Published var gateDepth = 36.0
    @Published var transpose = 0.0 {
        didSet { pitch.pitch = Float(transpose * 100) }
    }

    private let root: URL
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let inputMixer = AVAudioMixerNode()
    private var atomPlayers: [String: AVAudioPlayerNode] = [:]
    private let pitch = AVAudioUnitTimePitch()
    private let slowSpeed = AVAudioUnitVarispeed()
    private let slowPitchCorrection = AVAudioUnitTimePitch()
    private let filter = AVAudioUnitEQ(numberOfBands: 1)
    private let distortion = AVAudioUnitDistortion()
    private let chorus = AVAudioUnitDelay()
    private let phaser = AVAudioUnitEQ(numberOfBands: 4)
    private let gate = AVAudioUnitEQ(numberOfBands: 0)
    private let delay = AVAudioUnitDelay()
    private let reverb = AVAudioUnitReverb()
    private let envelope = AVAudioUnitEQ(numberOfBands: 0)
    private var timer: Timer?
    private var playbackStart: Date?
    private var playbackPositionOffset = 0.0
    private var clipDuration = 0.0
    private var isLooping = false
    private var isPausedAtZeroTempo = false
    private var events: [MelodyEvent] = []
    private var playbackRate = 1.0
    private var generationID = UUID()

    init(root: URL) {
        self.root = root
        loadMolecules()
        configureAudio()
        timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: true) { [weak self] _ in
            DispatchQueue.main.async {
                self?.updatePlaybackState()
            }
        }
    }

    deinit {
        timer?.invalidate()
    }

    var selectedMolecule: Molecule? {
        molecules.first { $0.fileName == selectedMoleculeID }
    }

    var moleculeElements: Set<String> {
        guard let formula = selectedMolecule?.formula else { return [] }
        let pattern = try? NSRegularExpression(pattern: "[A-Z][a-z]?")
        let range = NSRange(formula.startIndex..., in: formula)
        return Set(pattern?.matches(in: formula, range: range).compactMap {
            Range($0.range, in: formula).map { String(formula[$0]) }
        } ?? [])
    }

    var highlightedElements: Set<String> {
        if sourceKind == "elements" {
            return selectedElements
        }
        return moleculeElements
    }

    var involvedElements: Set<String> {
        if playbackMode == "elements" && sourceKind == "elements" {
            return currentAtoms
        }
        return Set(currentEvent?.elements ?? [])
    }

    func generateAndPlay(force: Bool = false) {
        guard !isBusy else { return }
        var arguments = ["--kind", sourceKind]
        if sourceKind == "molecule" {
            guard let molecule = selectedMolecule else {
                status = "Nema dostupne molekule za reprodukciju."
                return
            }
            arguments += ["--mode", mode, "--file-name", molecule.fileName]
        } else {
            guard !selectedElements.isEmpty else {
                status = "Odaberite barem jedan atom u periodnom sustavu."
                return
            }
            let symbols = selectedElements.sorted()
            arguments += ["--symbols", symbols.joined(separator: ",")]
        }
        if force {
            arguments.append("--force")
        }

        isBusy = true
        status = force ? "Ponovno generiram zvuk..." : "Tražim spremljeni zvuk ili generiram novi..."
        let token = UUID()
        generationID = token
        let label = sourceKind == "molecule" ? (selectedMolecule?.name ?? "Molekula") : "Atomi"
        let bridgePath = root.appendingPathComponent("native_audio_bridge.py").path
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let result = Self.runBridge(path: bridgePath, arguments: arguments)
            DispatchQueue.main.async {
                guard let self else { return }
                self.isBusy = false
                guard self.generationID == token else {
                    switch result {
                    case .success:
                        self.status = "Zaustavljeno. Generirani zvuk je spremljen."
                    case .failure(let error):
                        self.status = "Zaustavljeno; generiranje nije uspjelo: \(error.localizedDescription)"
                    }
                    return
                }
                switch result {
                case .success(let rendered):
                    self.startPlayback(rendered, label: label)
                case .failure(let error):
                    self.status = "Generiranje nije uspjelo: \(error.localizedDescription)"
                }
            }
        }
    }

    func stop() {
        generationID = UUID()
        resetPlayback()
        status = isBusy ? "Zaustavljeno. Dovršavam spremanje generiranog zvuka..." : "Zaustavljeno."
    }

    private func resetPlayback() {
        player.stop()
        for node in atomPlayers.values {
            node.stop()
            engine.detach(node)
        }
        atomPlayers.removeAll()
        engine.reset()
        isPlaying = false
        isPausedAtZeroTempo = false
        playbackStart = nil
        playbackPositionOffset = 0
        currentEvent = nil
        currentAtoms = []
        playbackMode = ""
        isLooping = false
        envelope.globalGain = -96
    }

    func stopAtom(_ symbol: String) {
        guard currentAtoms.contains(symbol), let node = atomPlayers[symbol] else { return }
        node.stop()
        currentAtoms.remove(symbol)
        if currentAtoms.isEmpty {
            stop()
        } else {
            status = "Zaustavljen atom \(symbol). Ostali atomi nastavljaju svirati."
        }
    }

    func toggleElement(_ symbol: String) {
        guard sourceKind == "elements" else { return }
        if selectedElements.contains(symbol) {
            selectedElements.remove(symbol)
        } else {
            selectedElements.insert(symbol)
        }
    }

    private func loadMolecules() {
        let manifestURL = root.appendingPathComponent("spectra/manifest.json")
        do {
            let data = try Data(contentsOf: manifestURL)
            let decoder = JSONDecoder()
            decoder.keyDecodingStrategy = .convertFromSnakeCase
            let entries = try decoder.decode([Molecule].self, from: data)
            molecules = entries.filter {
                ($0.status == "downloaded" || $0.status == "already_valid") &&
                    FileManager.default.fileExists(
                        atPath: root.appendingPathComponent("spectra/\($0.fileName)").path
                    )
            }
            selectedMoleculeID = molecules.first?.fileName ?? ""
            if molecules.isEmpty {
                status = "Manifest nema dostupnih valjanih NIST spektara."
            }
        } catch {
            status = "Ne mogu učitati spectra/manifest.json: \(error.localizedDescription)"
        }
    }

    private func configureAudio() {
        engine.attach(player)
        engine.attach(inputMixer)
        engine.attach(pitch)
        engine.attach(slowSpeed)
        engine.attach(slowPitchCorrection)
        engine.attach(filter)
        engine.attach(distortion)
        engine.attach(chorus)
        engine.attach(phaser)
        engine.attach(gate)
        engine.attach(delay)
        engine.attach(reverb)
        engine.attach(envelope)

        let nodes: [AVAudioNode] = [
            inputMixer, pitch, slowSpeed, slowPitchCorrection, filter, distortion,
            chorus, phaser, gate, delay, reverb, envelope,
        ]
        engine.connect(player, to: inputMixer, format: nil)
        for pair in zip(nodes, nodes.dropFirst()) {
            engine.connect(pair.0, to: pair.1, format: nil)
        }
        engine.connect(envelope, to: engine.mainMixerNode, format: nil)

        filter.bands[0].filterType = .resonantLowPass
        filter.bands[0].bypass = false
        for (index, band) in phaser.bands.enumerated() {
            band.filterType = .bandStop
            band.frequency = Float(500 + index * 900)
            band.bandwidth = 0.7
            band.bypass = false
        }
        distortion.loadFactoryPreset(.multiBrokenSpeaker)
        reverb.loadFactoryPreset(.mediumHall)
        chorus.delayTime = 0.025
        chorus.feedback = 12
        envelope.globalGain = -96
        engine.mainMixerNode.outputVolume = Float(masterVolume)
        updateAudioControls()
        do {
            try engine.start()
        } catch {
            status = "AudioEngine se nije pokrenuo: \(error.localizedDescription)"
        }
    }

    private func updateAudioControls() {
        filter.bypass = !filterEnabled
        switch filterType {
        case "high": filter.bands[0].filterType = .resonantHighPass
        case "band": filter.bands[0].filterType = .bandPass
        case "notch": filter.bands[0].filterType = .bandStop
        default: filter.bands[0].filterType = .resonantLowPass
        }
        filter.bands[0].frequency = Float(cutoff)
        filter.bands[0].bandwidth = Float(min(5, max(0.05, 2 / max(resonance, 0.1))))
        distortion.bypass = !distortionEnabled
        distortion.wetDryMix = Float(distortionMix)
        distortion.preGain = Float(distortionDrive)
        chorus.bypass = !chorusEnabled
        chorus.wetDryMix = Float(chorusMix)
        chorus.feedback = Float(chorusFeedback)
        phaser.bypass = !phaserEnabled
        delay.bypass = !delayEnabled
        delay.wetDryMix = Float(delayMix)
        delay.delayTime = delaySync && bpm > 0
            ? min(2, 60 / bpm * delayDivision) : delayTime
        delay.feedback = Float(delayFeedback)
        reverb.bypass = !reverbEnabled
        reverb.wetDryMix = Float(reverbMix)
        if !gateEnabled {
            gate.globalGain = 0
        }
    }

    private func updateTempo() {
        updateAudioControls()
        guard isLooping, isPlaying || isPausedAtZeroTempo else { return }
        if bpm <= 0 {
            if isPlaying, let playbackStart {
                playbackPositionOffset += Date().timeIntervalSince(playbackStart) * playbackRate
                player.pause()
                isPlaying = false
                isPausedAtZeroTempo = true
                self.playbackStart = nil
                status = "Pauzirano na 0 BPM."
            }
            return
        }
        if isPlaying, let playbackStart {
            playbackPositionOffset += Date().timeIntervalSince(playbackStart) * playbackRate
            self.playbackStart = Date()
        }
        setPlaybackRate(bpm / 112.0)
        if isPausedAtZeroTempo {
            player.play()
            isPlaying = true
            isPausedAtZeroTempo = false
            playbackStart = Date()
            status = "Reprodukcija — \(Int(bpm)) BPM."
        }
    }

    private func setPlaybackRate(_ rate: Double) {
        playbackRate = rate
        let slowRate = min(1.0, max(0.25, rate / 0.03125))
        slowSpeed.rate = Float(slowRate)
        slowPitchCorrection.pitch = Float(-1200 * log2(slowRate))
        slowPitchCorrection.bypass = slowRate == 1
        pitch.rate = Float(rate / slowRate)
    }

    private func startPlayback(_ rendered: RenderResult, label: String) {
        do {
            let paths = rendered.mode == "elements" ? rendered.stems : ["": rendered.path]
            guard !paths.isEmpty else { throw BridgeError.message("Nema zvučnih datoteka.") }
            var buffers: [String: AVAudioPCMBuffer] = [:]
            for (symbol, path) in paths {
                let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
                guard file.length > 0, file.length <= Int64(UInt32.max),
                      let buffer = AVAudioPCMBuffer(
                        pcmFormat: file.processingFormat,
                        frameCapacity: AVAudioFrameCount(file.length)
                      ) else {
                    throw BridgeError.message("Nevaljana ili prevelika audio datoteka.")
                }
                try file.read(into: buffer)
                buffers[symbol] = buffer
            }
            guard let firstBuffer = buffers.values.first else {
                throw BridgeError.message("Nema zvučnih podataka.")
            }
            guard buffers.values.allSatisfy({
                $0.frameLength == firstBuffer.frameLength && $0.format == firstBuffer.format
            }) else {
                throw BridgeError.message("Atomski slojevi nemaju jednako trajanje ili format.")
            }
            resetPlayback()
            events = rendered.events
            currentAtoms = Set(rendered.atoms)
            playbackMode = rendered.mode
            clipDuration = Double(firstBuffer.frameLength) / firstBuffer.format.sampleRate
            isLooping = rendered.mode == "melody"
            playbackPositionOffset = 0
            setPlaybackRate(isLooping && bpm > 0 ? bpm / 112.0 : 1)
            if rendered.mode == "elements" {
                for (symbol, buffer) in buffers {
                    let node = AVAudioPlayerNode()
                    engine.attach(node)
                    engine.connect(node, to: inputMixer, format: buffer.format)
                    node.scheduleBuffer(buffer, at: nil, options: [], completionHandler: nil)
                    atomPlayers[symbol] = node
                }
            } else {
                player.scheduleBuffer(firstBuffer, at: nil, options: isLooping ? [.loops] : [])
            }
            if !engine.isRunning {
                try engine.start()
            }
            playbackStart = Date()
            isPlaying = true
            if isLooping && bpm <= 0 {
                isPlaying = false
                isPausedAtZeroTempo = true
                status = "Generirano; pauzirano na 0 BPM."
            } else {
                if rendered.mode == "elements" {
                    #if SYNTH_TESTING
                    for node in atomPlayers.values { node.play() }
                    #else
                    let startTime = AVAudioTime(
                        hostTime: mach_absolute_time() + AVAudioTime.hostTime(forSeconds: 0.1)
                    )
                    for node in atomPlayers.values { node.play(at: startTime) }
                    playbackStart = Date().addingTimeInterval(0.1)
                    #endif
                } else {
                    player.play()
                }
                status = "\(rendered.cached ? "Spremljeni zvuk" : "Generirani zvuk"): \(label)."
            }
        } catch {
            resetPlayback()
            status = "Ne mogu reproducirati generirani WAV: \(error.localizedDescription)"
        }
    }

    private func updatePlaybackState() {
        if isPlaying, let playbackStart {
            let elapsed = max(0, Date().timeIntervalSince(playbackStart))
            let sourcePosition = playbackPositionOffset + elapsed * playbackRate
            let position = isLooping
                ? sourcePosition.truncatingRemainder(dividingBy: max(clipDuration, 0.001))
                : sourcePosition

            if !isLooping && position >= clipDuration {
                stop()
                return
            }

            let event = events.last(where: { $0.start <= position && position <= $0.start + $0.duration })
            if currentEvent?.id != event?.id {
                currentEvent = event
            }
            updateEnvelope(position: position)
        }

        if phaserEnabled {
            let phase = Date().timeIntervalSince1970 * 2 * .pi * phaserRate
            for (index, band) in phaser.bands.enumerated() {
                let offset = sin(phase + Double(index) * 0.8) * phaserDepth * 700
                band.frequency = Float(min(15000, max(80, 500 + index * 900 + Int(offset))))
            }
        }
        if chorusEnabled {
            let phase = Date().timeIntervalSince1970 * 2 * .pi * chorusRate
            chorus.delayTime = 0.025 + sin(phase) * chorusDepth
        }
        if gateEnabled && bpm > 0 && isPlaying {
            let cycles = Date().timeIntervalSince1970 * bpm / 60 * gateDivision
            gate.globalGain = cycles.truncatingRemainder(dividingBy: 1) < gateDuty
                ? 0 : Float(-gateDepth)
        } else {
            gate.globalGain = 0
        }
        if filterEnabled && lfoEnabled {
            let phase = Date().timeIntervalSince1970 * 2 * .pi * lfoRate
            let modulation = pow(2, lfoDepth * sin(phase))
            filter.bands[0].frequency = Float(min(18000, max(40, cutoff * modulation)))
        } else {
            filter.bands[0].frequency = Float(cutoff)
        }
    }

    private func updateEnvelope(position: Double) {
        let attackTime = min(max(0.001, attack), max(0.001, clipDuration * 0.4))
        let decayTime = min(max(0, decay), max(0, (clipDuration - attackTime) * 0.4))
        let releaseTime = min(max(0.001, release), max(0.001, clipDuration * 0.45))
        let releaseStart = max(attackTime + decayTime, clipDuration - releaseTime)
        var level: Double

        if position < attackTime {
            level = position / attackTime
        } else if position < attackTime + decayTime && decayTime > 0 {
            let progress = (position - attackTime) / decayTime
            level = 1 - (1 - sustain) * progress
        } else if position >= releaseStart {
            let progress = min(1, (position - releaseStart) / releaseTime)
            level = sustain * (1 - progress)
        } else {
            level = sustain
        }

        envelope.globalGain = Float(20 * log10(max(0.0001, min(1, level))))
    }

    private static func runBridge(
        path: String,
        arguments: [String]
    ) -> Result<RenderResult, BridgeError> {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        process.arguments = ["python3", path] + arguments
        let output = Pipe()
        let errors = Pipe()
        process.standardOutput = output
        process.standardError = errors

        do {
            try process.run()
            let outputData = output.fileHandleForReading.readDataToEndOfFile()
            let errorData = errors.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            guard process.terminationStatus == 0 else {
                let message = String(data: errorData, encoding: .utf8) ?? "Python renderer failed."
                return .failure(.message(message.trimmingCharacters(in: .whitespacesAndNewlines)))
            }
            let result = try JSONDecoder().decode(RenderResult.self, from: outputData)
            return .success(result)
        } catch {
            return .failure(.message(error.localizedDescription))
        }
    }

    #if SYNTH_TESTING
    func prepareOfflineTest() throws {
        engine.stop()
        try engine.enableManualRenderingMode(
            .offline, format: engine.mainMixerNode.outputFormat(forBus: 0), maximumFrameCount: 4096
        )
    }

    func startOfflineTest(_ result: RenderResult) {
        startPlayback(result, label: "Test")
        envelope.globalGain = 0
    }

    func renderOfflineTest() throws -> AVAudioPCMBuffer {
        guard let buffer = AVAudioPCMBuffer(
            pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096
        ) else { throw BridgeError.message("Nije moguće napraviti testni međuspremnik.") }
        let result = try engine.renderOffline(4096, to: buffer)
        guard result == .success else {
            throw BridgeError.message("Offline renderiranje nije uspjelo: \(result.rawValue)")
        }
        return buffer
    }

    var testAtomStates: [String: Bool] {
        atomPlayers.mapValues { $0.isPlaying }
    }

    var testPlaybackRate: Double {
        Double(pitch.rate) * Double(slowSpeed.rate)
    }

    var testDelayTime: Double { delay.delayTime }
    var testGateGain: Float { gate.globalGain }

    func testUpdatePlayback() {
        updatePlaybackState()
        envelope.globalGain = 0
    }
    #endif
}

private struct ContentView: View {
    @EnvironmentObject private var model: SynthModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                header
                sourcePanel
                playbackPanel
                periodicPanel
                filterPanel
                envelopePanel
                effectsPanel
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(minWidth: 1050, minHeight: 850)
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Kemijski Synth").font(.largeTitle.bold())
            Text("NIST IR spektar → melodija → live analog-style obrada")
                .foregroundStyle(.secondary)
            Text(model.status)
                .font(.callout)
                .foregroundStyle(model.isBusy ? .orange : .secondary)
        }
    }

    private var sourcePanel: some View {
        GroupBox("Izvor zvuka") {
            VStack(alignment: .leading, spacing: 10) {
                Picker("Izvor", selection: $model.sourceKind) {
                    Text("NIST molekula").tag("molecule")
                    Text("Atomi").tag("elements")
                }
                .pickerStyle(.segmented)
                .disabled(model.isBusy)
                if model.sourceKind == "molecule" {
                    HStack {
                        Picker("Molekula", selection: $model.selectedMoleculeID) {
                            ForEach(model.molecules) { molecule in
                                Text("\(molecule.name) — \(molecule.formula)")
                                    .tag(molecule.fileName)
                            }
                        }
                        .frame(maxWidth: 420)
                        .disabled(model.isBusy)
                        Picker("Način", selection: $model.mode) {
                            Text("Melodija").tag("melody")
                            Text("Vjerno spektru").tag("faithful")
                        }
                        .frame(width: 190)
                        .disabled(model.isBusy)
                    }
                } else {
                    Text("Odaberite atome klikom na periodni sustav.")
                        .foregroundStyle(.secondary)
                }
                HStack {
                    Text("Tempo: \(Int(model.bpm)) BPM")
                        .frame(width: 130, alignment: .leading)
                    Slider(value: $model.bpm, in: 0...300, step: 1)
                        .frame(maxWidth: 380)
                    Text("0 pauzira melodiju; tempo upravlja i sinkroniziranim FX-om")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                HStack {
                    Button(model.isBusy ? "Pripremam…" : "Sviraj / učitaj") {
                        model.generateAndPlay()
                    }
                    .keyboardShortcut(.defaultAction)
                    .disabled(model.isBusy)
                    Button("Ponovno generiraj") {
                        model.generateAndPlay(force: true)
                    }
                    .disabled(model.isBusy)
                    Button("STOP") { model.stop() }
                        .keyboardShortcut(.escape, modifiers: [])
                        .tint(.red)
                    Slider(value: $model.masterVolume, in: 0...1)
                        .frame(maxWidth: 180)
                    Text("Glasnoća")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Text("Sviraj koristi spremljeni zvuk kad postoji; ponovno generiranje nije potrebno.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .padding(6)
        }
    }

    private var periodicPanel: some View {
        GroupBox("Periodni sustav — sastav molekule / izbor atoma") {
            VStack(alignment: .leading, spacing: 5) {
                ForEach(Array(PeriodicTable.periods.enumerated()), id: \.offset) { _, row in
                    HStack(spacing: 3) {
                        ForEach(Array(row.enumerated()), id: \.offset) { _, symbol in
                            elementCell(symbol)
                        }
                    }
                }
                HStack(spacing: 3) {
                    Text("Ln").frame(width: 34, height: 30)
                    ForEach(PeriodicTable.lanthanides, id: \.self) { elementCell($0) }
                }
                HStack(spacing: 3) {
                    Text("An").frame(width: 34, height: 30)
                    ForEach(PeriodicTable.actinides, id: \.self) { elementCell($0) }
                }
                HStack(spacing: 14) {
                    legend("U molekuli / odabrano", color: .blue.opacity(0.25))
                    legend("Trenutno svira", color: .orange.opacity(0.45))
                    if model.sourceKind == "elements" {
                        Text("Odabrano: \(model.selectedElements.sorted().joined(separator: ", "))")
                            .foregroundStyle(.secondary)
                    }
                }
                .font(.caption)
                .padding(.top, 4)
            }
            .padding(6)
        }
    }

    @ViewBuilder
    private func elementCell(_ symbol: String) -> some View {
        if symbol.isEmpty {
            Color.clear.frame(width: 34, height: 30)
        } else {
            let involved = model.involvedElements.contains(symbol)
            let selected = model.highlightedElements.contains(symbol)
            Button {
                model.toggleElement(symbol)
            } label: {
                Text(symbol)
                    .font(.system(size: 11, weight: .semibold))
                    .frame(width: 34, height: 30)
                    .background(
                        involved ? Color.orange.opacity(0.45) :
                            (selected ? Color.blue.opacity(0.25) : Color.gray.opacity(0.10))
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 4))
            }
            .buttonStyle(.plain)
            .disabled(model.sourceKind != "elements" || model.isBusy)
            .help(model.sourceKind == "elements" ? "Odaberi \(symbol)" : symbol)
        }
    }

    private func legend(_ title: String, color: Color) -> some View {
        HStack(spacing: 5) {
            RoundedRectangle(cornerRadius: 3).fill(color).frame(width: 14, height: 14)
            Text(title).foregroundStyle(.secondary)
        }
    }

    private var filterPanel: some View {
        GroupBox("Filter i LFO") {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Toggle("Filter", isOn: $model.filterEnabled)
                    Picker("Vrsta", selection: $model.filterType) {
                        Text("Low-pass").tag("low")
                        Text("High-pass").tag("high")
                        Text("Band-pass").tag("band")
                        Text("Notch").tag("notch")
                    }
                    .frame(width: 230)
                    .disabled(!model.filterEnabled)
                }
                sliderRow("Cutoff", value: $model.cutoff, range: 40...18000, suffix: "Hz")
                    .disabled(!model.filterEnabled)
                sliderRow("Rezonancija / širina", value: $model.resonance, range: 0.1...10, suffix: "")
                    .disabled(!model.filterEnabled)
                Toggle("LFO modulira filter", isOn: $model.lfoEnabled)
                sliderRow("LFO rate", value: $model.lfoRate, range: 0.05...12, suffix: "Hz")
                    .disabled(!model.lfoEnabled)
                sliderRow("LFO depth", value: $model.lfoDepth, range: 0...1, suffix: "")
                    .disabled(!model.lfoEnabled)
            }
            .padding(6)
        }
    }

    private var envelopePanel: some View {
        GroupBox("ADSR envelope") {
            HStack(spacing: 18) {
                sliderRow("Attack", value: $model.attack, range: 0.001...2, suffix: "s")
                sliderRow("Decay", value: $model.decay, range: 0...2, suffix: "s")
                sliderRow("Sustain", value: $model.sustain, range: 0...1, suffix: "")
                sliderRow("Release", value: $model.release, range: 0.01...3, suffix: "s")
            }
            .padding(6)
        }
    }

    private var effectsPanel: some View {
        GroupBox("FX — uključite efekte i podešavajte ih uživo") {
            VStack(alignment: .leading, spacing: 8) {
                effectRow("Distortion", enabled: $model.distortionEnabled) {
                    HStack {
                        Picker("Vrsta", selection: $model.distortionPreset) {
                            Text("Speaker").tag("speaker")
                            Text("Lo-fi").tag("lofi")
                            Text("Funk").tag("funk")
                        }.frame(width: 170)
                        sliderRow("Drive", value: $model.distortionDrive, range: -30...20, suffix: "dB")
                        sliderRow("Mix", value: $model.distortionMix, range: 0...100, suffix: "%")
                    }
                }
                effectRow("Chorus", enabled: $model.chorusEnabled) {
                    HStack {
                        sliderRow("Mix", value: $model.chorusMix, range: 0...100, suffix: "%")
                        sliderRow("Rate", value: $model.chorusRate, range: 0.05...8, suffix: "Hz")
                        sliderRow("Depth", value: $model.chorusDepth, range: 0...0.015, suffix: "s")
                        sliderRow("Feedback", value: $model.chorusFeedback, range: 0...80, suffix: "%")
                    }
                }
                effectRow("Phaser", enabled: $model.phaserEnabled) {
                    HStack {
                        sliderRow("Sweep depth", value: $model.phaserDepth, range: 0.1...1.5, suffix: "")
                        sliderRow("Rate", value: $model.phaserRate, range: 0.05...12, suffix: "Hz")
                    }
                }
                effectRow("Delay", enabled: $model.delayEnabled) {
                    HStack {
                        sliderRow("Mix", value: $model.delayMix, range: 0...100, suffix: "%")
                        sliderRow("Vrijeme", value: $model.delayTime, range: 0.05...1.2, suffix: "s")
                            .disabled(model.delaySync)
                        sliderRow("Feedback", value: $model.delayFeedback, range: 0...90, suffix: "%")
                        Toggle("BPM sync", isOn: $model.delaySync)
                        if model.delaySync {
                            Picker("Doba", selection: $model.delayDivision) {
                                Text("1/16").tag(0.25)
                                Text("1/8").tag(0.5)
                                Text("1/4").tag(1.0)
                                Text("1/2").tag(2.0)
                            }.frame(width: 110)
                        }
                    }
                }
                effectRow("Reverb", enabled: $model.reverbEnabled) {
                    HStack {
                        Picker("Prostor", selection: $model.reverbPreset) {
                            Text("Room").tag("room")
                            Text("Hall").tag("hall")
                            Text("Plate").tag("plate")
                            Text("Cathedral").tag("cathedral")
                        }.frame(width: 180)
                        sliderRow("Mix", value: $model.reverbMix, range: 0...100, suffix: "%")
                    }
                }
                effectRow("Trance gate", enabled: $model.gateEnabled) {
                    HStack {
                        Picker("Ritam", selection: $model.gateDivision) {
                            Text("1/4").tag(1.0)
                            Text("1/8").tag(2.0)
                            Text("1/16").tag(4.0)
                        }.frame(width: 120)
                        sliderRow("Otvoreno", value: $model.gateDuty, range: 0.1...0.9, suffix: "")
                        sliderRow("Dubina", value: $model.gateDepth, range: 0...90, suffix: "dB")
                    }
                }
                sliderRow("Transpozicija", value: $model.transpose, range: -12...12, suffix: "polutonova")
                Text("Sinkronizirani delay ograničen je na 2 s; gate je modulacija glasnoće.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .padding(6)
        }
    }

    private var playbackPanel: some View {
        GroupBox("Trenutna reprodukcija") {
            if let event = model.currentEvent {
                Text(
                    "\(event.note)  •  IR \(event.wavenumber, specifier: "%.1f") cm⁻¹  •  \(event.assignment)"
                )
                .font(.headline)
                Text("Povezani elementi: \(event.elements.joined(separator: ", "))")
                    .foregroundStyle(.secondary)
            } else if model.isPlaying {
                Text(
                    model.playbackMode == "elements"
                        ? "Sviraju atomi: \(model.currentAtoms.sorted().joined(separator: ", "))"
                        : "Sviraju generirani tonovi."
                )
            } else {
                Text("Pokrenite zvuk za prikaz aktivnog tona i elemenata.")
                    .foregroundStyle(.secondary)
            }
            if model.playbackMode == "elements" && !model.currentAtoms.isEmpty {
                Text("Zaustavi pojedini atom:")
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(model.currentAtoms.sorted(), id: \.self) { symbol in
                            Button("■ \(symbol)") { model.stopAtom(symbol) }
                        }
                    }
                }
            }
        }
    }

    private func sliderRow(
        _ title: String,
        value: Binding<Double>,
        range: ClosedRange<Double>,
        suffix: String
    ) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(title)
                Spacer(minLength: 4)
                Text("\(value.wrappedValue, specifier: "%.2f") \(suffix)")
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }
            Slider(value: value, in: range)
        }
        .frame(maxWidth: .infinity)
    }

    private func effectRow<Content: View>(
        _ title: String,
        enabled: Binding<Bool>,
        @ViewBuilder content: () -> Content
    ) -> some View {
        HStack(alignment: .center, spacing: 16) {
            Toggle(title, isOn: enabled)
                .frame(width: 160, alignment: .leading)
            content()
        }
    }
}

#if !SYNTH_TESTING
@main
private struct KemijskiSynthNativeApp: App {
    @StateObject private var model: SynthModel

    init() {
        let rootPath = CommandLine.arguments.last ?? FileManager.default.currentDirectoryPath
        _model = StateObject(
            wrappedValue: SynthModel(root: URL(fileURLWithPath: rootPath, isDirectory: true))
        )
    }

    var body: some Scene {
        WindowGroup("Kemijski Synth") {
            ContentView()
                .environmentObject(model)
                .onAppear {
                    NSApplication.shared.setActivationPolicy(.regular)
                    NSApplication.shared.activate(ignoringOtherApps: true)
                }
        }
        .windowResizability(.contentSize)
    }
}
#endif
