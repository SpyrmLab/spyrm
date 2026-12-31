// SPDX-License-Identifier: MIT
import Foundation
import ImageIO
import Vision

// Decode one bounded thumbnail with orientation applied. Avoid decoding full
// camera images or iterating multiple frames of an animation.
guard CommandLine.arguments.count == 2 else { exit(2) }
let input = URL(fileURLWithPath: CommandLine.arguments[1])
guard let src = CGImageSourceCreateWithURL(input as CFURL, nil),
      let meta = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString:Any],
      let width = meta[kCGImagePropertyPixelWidth] as? Int,
      let height = meta[kCGImagePropertyPixelHeight] as? Int,
      (1...16000).contains(width), (1...16000).contains(height), width * height <= 40000000,
      let image = CGImageSourceCreateThumbnailAtIndex(src, 0, [
        kCGImageSourceThumbnailMaxPixelSize: 2400,
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true
      ] as CFDictionary) else { exit(2) }
let text = VNRecognizeTextRequest()
text.recognitionLevel = .fast
text.usesLanguageCorrection = false
let labels = VNClassifyImageRequest()
let handler = VNImageRequestHandler(cgImage: image, options: [:])
do {
    try handler.perform([text])
    let lines = (text.results ?? []).prefix(100).compactMap { $0.topCandidates(1).first?.string }
    var tags: [[String: Any]] = []
    do {
        try handler.perform([labels])
        tags = (labels.results ?? []).filter { $0.confidence >= 0.1 }.prefix(5).map {
            ["name": $0.identifier, "score": $0.confidence]
        }
    } catch { /* The OCR result is still useful without scene labels. */ }
    let data = try JSONSerialization.data(withJSONObject: [
        "text": String(lines.joined(separator: "\n").prefix(12000)),
        "labels": tags, "width": width, "height": height
    ])
    FileHandle.standardOutput.write(data)
} catch { exit(3) }
