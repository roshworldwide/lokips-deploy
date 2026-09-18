#!/usr/bin/env swift
import AppKit

let brandColor = NSColor(red: 0.114, green: 0.608, blue: 0.941, alpha: 1.0)
let glyphColor = NSColor.white

let size = NSSize(width: 1024, height: 1024)
let img = NSImage(size: size)
img.lockFocus()

brandColor.setFill()
NSBezierPath(roundedRect: NSRect(origin: .zero, size: size), xRadius: 0, yRadius: 0).fill()

let glyph: NSString = "L"
let para = NSMutableParagraphStyle()
para.alignment = .center
let attrs: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 720, weight: .heavy),
    .foregroundColor: glyphColor,
    .paragraphStyle: para,
]
let glyphSize = glyph.size(withAttributes: attrs)
let glyphRect = NSRect(
    x: (size.width - glyphSize.width) / 2,
    y: (size.height - glyphSize.height) / 2 - 30,
    width: glyphSize.width,
    height: glyphSize.height
)
glyph.draw(in: glyphRect, withAttributes: attrs)

img.unlockFocus()

guard
    let tiff = img.tiffRepresentation,
    let bitmap = NSBitmapImageRep(data: tiff),
    let pngData = bitmap.representation(using: .png, properties: [:])
else {
    FileHandle.standardError.write("Failed to encode PNG\n".data(using: .utf8)!)
    exit(1)
}

let scriptURL = URL(fileURLWithPath: CommandLine.arguments[0])
let projectRoot = scriptURL.deletingLastPathComponent().deletingLastPathComponent()
let outURL = projectRoot
    .appendingPathComponent("LokipsiOS")
    .appendingPathComponent("Resources")
    .appendingPathComponent("Assets.xcassets")
    .appendingPathComponent("AppIcon.appiconset")
    .appendingPathComponent("icon-1024.png")

do {
    try pngData.write(to: outURL)
    print("Wrote \(outURL.path) (\(pngData.count) bytes)")
} catch {
    FileHandle.standardError.write("Failed to write: \(error.localizedDescription)\n".data(using: .utf8)!)
    exit(1)
}
