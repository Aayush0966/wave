import AVFoundation
import CoreImage
import ImageIO
import Vision
import ExpoModulesCore
import UIKit

internal struct PhotoSticker: Record {
  @Field var imageUri: String = ""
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
        drawStickers(stickers, size: size)
      }
      let output = temporaryURL("jpg")
      try jpeg.write(to: output, options: .atomic)
      return output.absoluteString
    }

    AsyncFunction("videoFrame") { (uri: String) async throws -> [String: Double] in
      let asset = AVURLAsset(url: try localURL(uri))
      guard let video = try await asset.loadTracks(withMediaType: .video).first else {
        throw MediaEditError("No video track was found.")
      }
      let size = try await displaySize(video)
      return ["width": Double(size.width), "height": Double(size.height)]
    }

    AsyncFunction("editVideo") { (uri: String, stickers: [PhotoSticker], start: Double, end: Double, muted: Bool) async throws -> String in
      try await exportVideo(uri, stickers, start, end, muted, 1)
    }

    AsyncFunction("editZoomedVideo") { (uri: String, stickers: [PhotoSticker], start: Double, end: Double, muted: Bool, zoom: Double) async throws -> String in
      try await exportVideo(uri, stickers, start, end, muted, zoom)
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

private func drawStickers(_ stickers: [PhotoSticker], size: CGSize) {
  for sticker in stickers {
    let side = CGFloat(sticker.size) * min(size.width, size.height)
    let center = CGPoint(x: CGFloat(sticker.x) * size.width, y: CGFloat(sticker.y) * size.height)
    if let url = try? localURL(sticker.imageUri), let image = UIImage(contentsOfFile: url.path) {
      let scale = side / max(image.size.width, image.size.height)
      let w = image.size.width * scale
      let h = image.size.height * scale
      image.draw(in: CGRect(x: center.x - w / 2, y: center.y - h / 2, width: w, height: h))
    } else {
      let attributes: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: side)]
      let text = sticker.emoji as NSString
      let bounds = text.size(withAttributes: attributes)
      text.draw(at: CGPoint(x: center.x - bounds.width / 2, y: center.y - bounds.height / 2),
                withAttributes: attributes)
    }
  }
}

private func displaySize(_ track: AVAssetTrack) async throws -> CGSize {
  let size = try await track.load(.naturalSize)
  let transform = try await track.load(.preferredTransform)
  return CGRect(origin: .zero, size: size).applying(transform).standardized.size
}

private func exportVideo(_ uri: String, _ stickers: [PhotoSticker], _ start: Double, _ end: Double,
                         _ muted: Bool, _ zoom: Double) async throws -> String {
  let asset = AVURLAsset(url: try localURL(uri))
  guard let video = try await asset.loadTracks(withMediaType: .video).first else {
    throw MediaEditError("No video track was found.")
  }
  let size = try await displaySize(video)
  let duration = try await asset.load(.duration)
  let from = CMTime(seconds: start / 1000, preferredTimescale: 1000)
  let to = end > 0 ? CMTimeMinimum(duration, CMTime(seconds: end / 1000, preferredTimescale: 1000)) : duration
  guard from >= .zero, to > from, zoom >= 1, zoom <= 4, size.width > 0, size.height > 0,
        size.width * size.height <= 4096 * 2160 else {
    throw MediaEditError("Invalid clip or unsupported video dimensions.")
  }
  let input: AVAsset
  if muted {
    let silent = AVMutableComposition()
    guard let track = silent.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
      throw MediaEditError("Couldn’t create the silent clip.")
    }
    let range = try await video.load(.timeRange)
    try track.insertTimeRange(range, of: video, at: range.start)
    track.preferredTransform = try await video.load(.preferredTransform)
    input = silent
  } else {
    input = asset
  }
  guard let exporter = AVAssetExportSession(asset: input, presetName: AVAssetExportPresetHighestQuality) else {
    throw MediaEditError("Couldn’t create the video exporter.")
  }
  exporter.timeRange = CMTimeRange(start: from, end: to)
  if zoom > 1 || !stickers.isEmpty {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    let overlay = stickers.isEmpty ? nil : CIImage(image: UIGraphicsImageRenderer(size: size, format: format).image { _ in
      drawStickers(stickers, size: size)
    })
    exporter.videoComposition = AVVideoComposition(asset: input, applyingCIFiltersWithHandler: { request in
      let frame = request.sourceImage
      let rect = frame.extent
      let scale = CGFloat(zoom)
      let transform = CGAffineTransform(translationX: rect.midX * (1 - scale), y: rect.midY * (1 - scale))
        .scaledBy(x: scale, y: scale)
      let cropped = frame.transformed(by: transform).cropped(to: rect)
      request.finish(with: overlay?.composited(over: cropped) ?? cropped, context: nil)
    })
  }
  let output = temporaryURL("mp4")
  exporter.outputURL = output
  exporter.outputFileType = .mp4
  await exporter.export()
  guard exporter.status == .completed else {
    try? FileManager.default.removeItem(at: output)
    throw exporter.error ?? MediaEditError("Couldn’t export the edited video.")
  }
  return output.absoluteString
}
