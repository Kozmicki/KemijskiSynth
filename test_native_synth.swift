import AVFoundation
import Foundation

// Samostalni Swift test miješa stvarne AVAudio nodove u offline način radi provjere stupnjeva, FX-a i gatea.
func check(_ condition: @autoclosure () -> Bool, _ message: String) throws {
    if !condition() {
        throw NSError(domain: "NativeSynthTest", code: 1, userInfo: [
            NSLocalizedDescriptionKey: message,
        ])
    }
}

func writeTone(_ path: URL, frequency: Double) throws {
    let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 44100 * 5)!
    buffer.frameLength = buffer.frameCapacity
    for frame in 0..<Int(buffer.frameLength) {
        let value = Float(0.2 * sin(2 * .pi * frequency * Double(frame) / 44100))
        buffer.floatChannelData![0][frame] = value
        buffer.floatChannelData![1][frame] = value
    }
    let file = try AVAudioFile(forWriting: path, settings: format.settings)
    try file.write(from: buffer)
}

func energy(_ buffer: AVAudioPCMBuffer) -> Double {
    guard let channels = buffer.floatChannelData else { return 0 }
    return (0..<Int(buffer.frameLength)).reduce(0.0) {
        $0 + Double(channels[0][$1] * channels[0][$1])
    } / Double(buffer.frameLength)
}

@main
struct NativeSynthTest {
    static func main() throws {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("synth-test-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }
        let h = directory.appendingPathComponent("H.wav")
        let o = directory.appendingPathComponent("O.wav")
        try writeTone(h, frequency: 4000)
        try writeTone(o, frequency: 4000)

        let model = SynthModel(root: URL(fileURLWithPath: FileManager.default.currentDirectoryPath))
        try model.prepareOfflineTest()
        model.filterEnabled = false
        let atoms = RenderResult(
            path: "", mode: "elements", atoms: ["H", "O"], events: [],
            stems: ["H": h.path, "O": o.path], cached: false
        )
        model.startOfflineTest(atoms)
        for _ in 0..<5 { _ = try model.renderOfflineTest() }
        let bothEnergy = energy(try model.renderOfflineTest())
        try check(bothEnergy > 0.001, "Atoms did not produce audio")
        model.stopAtom("H")
        try check(model.testAtomStates["H"] == false, "H did not stop")
        try check(model.testAtomStates["O"] == true, "O stopped unexpectedly")
        for _ in 0..<4 { _ = try model.renderOfflineTest() }
        let oneEnergy = energy(try model.renderOfflineTest())
        try check(oneEnergy > 0.0001 && oneEnergy < bothEnergy * 0.5,
                  "Stopping one atom did not remove its audio")
        model.filterType = "low"
        model.cutoff = 200
        model.filterEnabled = true
        for _ in 0..<4 { _ = try model.renderOfflineTest() }
        let filteredEnergy = energy(try model.renderOfflineTest())
        try check(filteredEnergy < oneEnergy * 0.2, "Filter did not affect atom audio")
        model.stopAtom("O")
        try check(!model.isPlaying && model.currentAtoms.isEmpty, "Last atom did not stop playback")

        let molecule = RenderResult(
            path: h.path, mode: "faithful", atoms: ["H"], events: [],
            stems: [:], cached: true
        )
        model.filterEnabled = false
        model.startOfflineTest(molecule)
        for _ in 0..<5 { _ = try model.renderOfflineTest() }
        let moleculeEnergy = energy(try model.renderOfflineTest())
        model.filterEnabled = true
        for _ in 0..<4 { _ = try model.renderOfflineTest() }
        let filteredMolecule = energy(try model.renderOfflineTest())
        try check(moleculeEnergy > 0.0001 && filteredMolecule < moleculeEnergy * 0.2,
                  "Filter did not affect molecule audio")
        model.filterEnabled = false
        model.distortionMix = 100
        model.distortionDrive = 20
        model.distortionEnabled = true
        for _ in 0..<4 { _ = try model.renderOfflineTest() }
        let distorted = energy(try model.renderOfflineTest())
        try check(abs(distorted - moleculeEnergy) > moleculeEnergy * 0.1,
                  "Distortion did not affect molecule audio")
        model.distortionEnabled = false
        model.bpm = 120
        model.delaySync = true
        model.delayDivision = 0.5
        try check(abs(model.testDelayTime - 0.25) < 0.001, "Delay did not follow BPM")
        model.gateEnabled = true
        model.gateDuty = 0.1
        model.gateDepth = 60
        let gateDeadline = Date().addingTimeInterval(2)
        repeat {
            model.testUpdatePlayback()
            if model.testGateGain < -50 { break }
            Thread.sleep(forTimeInterval: 0.01)
        } while Date() < gateDeadline
        try check(model.testGateGain < -50, "Gate did not close")
        for _ in 0..<4 { _ = try model.renderOfflineTest() }
        let gated = energy(try model.renderOfflineTest())
        try check(gated < moleculeEnergy * 0.02, "Gate did not attenuate audio")
        model.gateEnabled = false
        model.stop()
        try check(!model.isPlaying, "STOP did not stop molecule audio")

        model.distortionEnabled = false
        model.bpm = 0
        let melody = RenderResult(
            path: h.path, mode: "melody", atoms: ["H"], events: [],
            stems: [:], cached: true
        )
        model.startOfflineTest(melody)
        try check(!model.isPlaying, "0 BPM did not pause playback")
        model.bpm = 1
        try check(model.isPlaying && abs(model.testPlaybackRate - 1.0 / 112) < 0.00001,
                  "1 BPM did not resume at the requested rate")
        model.bpm = 300
        try check(abs(model.testPlaybackRate - 300.0 / 112) < 0.00001,
                  "300 BPM did not use the requested rate")
        model.stop()

        let json = try JSONSerialization.data(withJSONObject: [
            "path": "", "mode": "elements", "atoms": ["H"], "events": [],
            "stems": ["H": h.path], "cached": false,
        ])
        let fakeBridge = "import time\ntime.sleep(0.3)\nprint('''\(String(decoding: json, as: UTF8.self))''')\n"
        try fakeBridge.write(to: directory.appendingPathComponent("native_audio_bridge.py"),
                             atomically: true, encoding: .utf8)
        let pending = SynthModel(root: directory)
        pending.sourceKind = "elements"
        pending.selectedElements = ["H"]
        pending.generateAndPlay()
        try check(pending.isBusy, "Generation did not start")
        pending.stop()
        let deadline = Date().addingTimeInterval(5)
        while pending.isBusy && Date() < deadline {
            RunLoop.current.run(until: Date().addingTimeInterval(0.02))
        }
        try check(!pending.isBusy && !pending.isPlaying, "STOP did not cancel pending playback")
        try check(pending.status.hasPrefix("Zaustavljeno"), "STOP status was overwritten")
        print("Native audio tests passed.")
    }
}
