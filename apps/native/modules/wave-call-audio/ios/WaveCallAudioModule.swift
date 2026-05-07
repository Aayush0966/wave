import AVFoundation
import ExpoModulesCore

public class WaveCallAudioModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WaveCallAudio")

    AsyncFunction("routes") {
      let session = AVAudioSession.sharedInstance()
      let selected = session.currentRoute.inputs.first?.uid
      let speaker = session.currentRoute.outputs.contains { $0.portType == .builtInSpeaker }
      let inputs: [[String: Any]] = (session.availableInputs ?? []).map { input in
        let builtIn = input.portType == .builtInMic
        return [
          "id": builtIn ? "phone" : input.uid,
          "name": builtIn ? "Phone" : input.portName,
          "kind": builtIn ? "phone" : (input.portType == .bluetoothHFP ? "bluetooth" : "headset"),
          "selected": !speaker && selected == input.uid
        ]
      }
      return inputs + [["id": "speaker", "name": "Speaker", "kind": "speaker", "selected": speaker]]
    }

    AsyncFunction("select") { (id: String) -> Bool in
      let session = AVAudioSession.sharedInstance()
      let inputs = session.availableInputs ?? []
      if id == "speaker" {
        try session.setPreferredInput(inputs.first { $0.portType == .builtInMic })
        try session.overrideOutputAudioPort(.speaker)
        return true
      }
      guard let input = inputs.first(where: { id == "phone" ? $0.portType == .builtInMic : $0.uid == id }) else {
        return false
      }
      try session.overrideOutputAudioPort(.none)
      try session.setPreferredInput(input)
      return true
    }

    AsyncFunction("clear") {
      let session = AVAudioSession.sharedInstance()
      try session.overrideOutputAudioPort(.none)
      try session.setPreferredInput(nil)
    }
  }
}
