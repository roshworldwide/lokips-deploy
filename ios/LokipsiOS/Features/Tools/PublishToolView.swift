import SwiftUI

/// Publishing a tool to the Web Network is a richer flow (cover-image upload,
/// code libraries, pricing, collaborators) that lives on the Lokips web app.
/// iOS keeps the entry point but directs creators to the web to upload — the
/// published tool then shows up here automatically.
struct PublishToolView: View {
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(spacing: 18) {
            Spacer()
            ZStack {
                Circle().fill(Color.lokipsBlue.opacity(0.12)).frame(width: 96, height: 96)
                Image(systemName: "globe").font(.system(size: 40)).foregroundStyle(.lokipsBlue)
            }

            Text("Publish on the web")
                .font(LokipsFont.sans(22, .bold)).foregroundStyle(.lokipsInk)

            Text("To list a tool on the Web Network — with a cover image, code libraries, pricing and collaborators — publish it from the Lokips web app. It’ll appear here automatically.")
                .font(LokipsFont.sans(15))
                .foregroundStyle(.lokipsMuted)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)

            Button {
                openURL(BuildConfig.webBaseURL)
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.up.right")
                    Text("Open Lokips on the web").font(LokipsFont.sans(16, .semibold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 22).padding(.vertical, 13)
                .background(Color.lokipsBlue).clipShape(Capsule())
            }
            .padding(.top, 4)

            Spacer()
            Spacer()
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.lokipsBackground)
        .navigationTitle("Publish a Tool")
        .navigationBarTitleDisplayMode(.inline)
    }
}

#Preview {
    NavigationStack { PublishToolView() }
}
