import AVFoundation
import CoreImage
import ImageIO
import Vision
import ExpoModulesCore
import UIKit

internal struct PhotoSticker: Record {
  @Field var emoji: String = ""
  @Field var x: Double = 0.5
  @Field var y: Double = 0.5
  @Field var size: Double = 0.2
}

public final class WaveMediaEditModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WaveMediaEdit")

    AsyncFunction("cutoutSticker") { (uri: String) -> String in
      guard #available(iOS 17.0, *) else { throw MediaEditError("Cutouts require iOS 17 or later.") }
      let url = try localURL(uri)
      let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: 1280
      ]
      guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
            let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
        throw MediaEditError("Couldn’t open the photo.")
      }
      let handler = VNImageRequestHandler(cgImage: image, options: [:])
      let request = VNGenerateForegroundInstanceMaskRequest()
      try handler.perform([request])
      guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
        throw MediaEditError("No distinct subject found.")
      }
      let masked = try observation.generateMaskedImage(
        ofInstances: observation.allInstances, from: handler, croppedToInstancesExtent: true
      )
      let result = CIImage(cvPixelBuffer: masked)
      guard let bitmap = CIContext().createCGImage(result, from: result.extent),
            let png = UIImage(cgImage: bitmap).pngData() else {
        throw MediaEditError("Couldn’t save the cutout.")
      }
      let output = temporaryURL("png")
      try png.write(to: output, options: .atomic)
      return output.absoluteString
    }

    AsyncFunction("decoratePhoto") { (uri: String, stickers: [PhotoSticker]) -> String in
      let source = try localURL(uri)
      guard let image = UIImage(contentsOfFile: source.path),
            image.size.width > 0, image.size.height > 0 else {
        throw MediaEditError("Couldn’t open the photo.")
      }
      let scale = min(1, 4096 / max(image.size.width, image.size.height))
      let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      format.opaque = true
      let renderer = UIGraphicsImageRenderer(size: size, format: format)
      let jpeg = renderer.jpegData(withCompressionQuality: 0.93) { _ in
        image.draw(in: CGRect(origin: .zero, size: size))
        for sticker in stickers {
          let font = UIFont.systemFont(ofSize: CGFloat(sticker.size) * min(size.width, size.height))
          let attributes: [NSAttributedString.Key: Any] = [.font: font]
          let text = sticker.emoji as NSString
          let bounds = text.size(withAttributes: attributes)
          text.draw(
            at: CGPoint(
              x: CGFloat(sticker.x) * size.width - bounds.width / 2,
              y: CGFloat(sticker.y) * size.height - bounds.height / 2
            ),
            withAttributes: attributes
          )
        }
      }
      let output = temporaryURL("jpg")
      try jpeg.write(to: output, options: .atomic)
      return output.absoluteString
    }

    AsyncFunction("removeVideoAudio") { (uri: String) async throws -> String in
      let asset = AVURLAsset(url: try localURL(uri))
      guard let video = try await asset.loadTracks(withMediaType: .video).first else {
        throw MediaEditError("No video track was found.")
      }
      let composition = AVMutableComposition()
      guard let track = composition.addMutableTrack(
        withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid
      ) else {
        throw MediaEditError("Couldn’t create the silent video.")
      }
      let range = try await video.load(.timeRange)
      try track.insertTimeRange(range, of: video, at: .zero)
      track.preferredTransform = try await video.load(.preferredTransform)
      guard let exporter = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetPassthrough) else {
        throw MediaEditError("Couldn’t export the silent video.")
      }
      let type: AVFileType = exporter.supportedFileTypes.contains(.mp4) ? .mp4 : .mov
      let output = temporaryURL(type == .mp4 ? "mp4" : "mov")
      exporter.outputFileType = type
      exporter.outputURL = output
      do {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
          exporter.exportAsynchronously {
            if exporter.status == .completed {
              continuation.resume()
            } else {
              continuation.resume(throwing: exporter.error ?? MediaEditError("Couldn’t finish saving the silent video."))
            }
          }
        }
      } catch {
        try? FileManager.default.removeItem(at: output)
        throw error
      }
      return output.absoluteString
    }
  }
}

private struct MediaEditError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

private func localURL(_ uri: String) throws -> URL {
  guard let url = URL(string: uri), url.isFileURL else {
    throw MediaEditError("Expected a local camera capture.")
  }
  return url
}

private func temporaryURL(_ suffix: String) -> URL {
  FileManager.default.temporaryDirectory
    .appendingPathComponent("wave-edit-\(UUID().uuidString)")
    .appendingPathExtension(suffix)
}
