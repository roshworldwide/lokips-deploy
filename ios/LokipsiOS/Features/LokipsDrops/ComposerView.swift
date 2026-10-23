import SwiftUI
import PhotosUI
import UIKit

struct ComposerView: View {
    @Bindable var store: DropsStore
    var eventId: String?
    @Environment(\.dismiss) private var dismiss
    @State private var ask = true
    @State private var picker: PhotosPickerItem?
    @State private var preview: UIImage?
    @State private var fileURL: URL?
    @State private var kind: DropKind = .photo
    @State private var seconds = 15
    @State private var more = false
    @State private var replyOff = false
    @State private var error: String?

    var body: some View {
        ZStack {
            DropTheme.stage.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    Button { if ask { ask = false } else { dismiss() } } label: {
                        Image(systemName: "xmark")
                            .frame(width: 40, height: 40)
                            .overlay(Circle().stroke(.white.opacity(0.3), lineWidth: 1))
                    }
                    Spacer()
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)
                .zIndex(2)
                HStack {
                    Text("Your media").font(.body.weight(.semibold))
                    Spacer()
                    PhotosPicker(selection: $picker, matching: .any(of: [.images, .videos])) {
                        Text("Manage").font(.subheadline.weight(.semibold)).padding(.horizontal, 16).frame(height: 36).background(.white.opacity(0.15), in: Capsule())
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 4)
                if let preview {
                    Image(uiImage: preview).resizable().scaledToFill().frame(maxWidth: .infinity, maxHeight: .infinity).clipped()
                } else {
                    Spacer()
                    Image(systemName: "camera").font(.system(size: 28)).foregroundStyle(.white.opacity(0.8))
                        .frame(maxWidth: .infinity)
                        .frame(height: 160)
                        .background(.white.opacity(0.08))
                    Spacer()
                }
                if fileURL != nil && kind == .photo {
                    Picker("Length", selection: $seconds) {
                        ForEach(DropRules.photoSeconds, id: \.self) { Text("\($0)s").tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)
                    .padding(.bottom, 8)
                }
                if let error { Text(error).font(.footnote).padding(.bottom, 8) }
                Button { Task { await post() } } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.up")
                        Text(eventId == nil ? "Drop it" : "Drop in event")
                    }
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: 320)
                    .frame(height: 48)
                    .background(DropTheme.blue, in: Capsule())
                    .opacity(fileURL == nil ? 0.5 : 1)
                }
                .disabled(fileURL == nil)
                .padding(.bottom, 16)
            }
            .foregroundStyle(.white)
            if preview != nil {
                VStack(alignment: .trailing, spacing: 12) {
                    tool("Aa", "Text")
                    tool(icon: "music.note", "Music").opacity(0.4)
                    tool(icon: "face.smiling", "Stickers")
                    tool(icon: "at", "Mention")
                    tool(icon: "ellipsis", "More") { more.toggle() }
                    if more {
                        Button(replyOff ? "Reply disabled" : "Disable reply") { replyOff.toggle() }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(DropTheme.ink)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                            .background(.white, in: Capsule())
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                .padding(.top, 88)
                .padding(.trailing, 12)
            }
            if ask { accessCard }
        }
        .onChange(of: picker) { _, item in
            Task { await load(item) }
        }
    }

    private var accessCard: some View {
        VStack(spacing: 8) {
            Spacer()
            Text("Photos and videos stay on this device. Lokips opens only what you pick for a drop.")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DropTheme.ink)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 20)
                .padding(.vertical, 16)
                .background(DropTheme.paper, in: Capsule())
            accessButton("Allow full access", fill: DropTheme.blue, text: .white) { ask = false }
            accessButton("Select photos and videos", fill: .white, text: DropTheme.ink) { ask = false }
            accessButton("Don't allow", fill: .white.opacity(0.9), text: DropTheme.muted) { ask = false }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 24)
    }

    private func accessButton(_ title: String, fill: Color, text: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(text)
                .frame(maxWidth: .infinity).frame(height: 48).background(fill, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private func tool(_ title: String, _ name: String) -> some View {
        VStack(spacing: 2) {
            Text(title).font(.subheadline.weight(.semibold)).frame(width: 36, height: 36).background(.white.opacity(0.16), in: Circle())
            Text(name).font(.system(size: 10))
        }
    }

    private func tool(icon: String, _ name: String, action: @escaping () -> Void = {}) -> some View {
        Button(action: action) {
            VStack(spacing: 2) {
                Image(systemName: icon).frame(width: 36, height: 36).background(.white.opacity(0.16), in: Circle())
                Text(name).font(.system(size: 10))
            }
        }
        .buttonStyle(.plain)
    }

    private func load(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        if let url = try? await item.loadTransferable(type: URL.self) {
            fileURL = url
            let ext = url.pathExtension.lowercased()
            kind = ["mp4", "mov", "m4v"].contains(ext) ? .video : .photo
            if kind == .photo, let data = try? Data(contentsOf: url), let image = UIImage(data: data) { preview = image }
        } else if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) {
            preview = image
            kind = .photo
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".jpg")
            try? image.jpegData(compressionQuality: 0.9)?.write(to: url)
            fileURL = url
        }
    }

    private func post() async {
        guard let fileURL else { return }
        if let size = try? fileURL.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > DropRules.maxBytes {
            error = "That file is over 200 MB."
            return
        }
        do {
            try await store.post(fileURL: fileURL, kind: kind, eventId: eventId, seconds: seconds)
            dismiss()
        } catch {
            self.error = "This drop couldn't be saved."
        }
    }
}
