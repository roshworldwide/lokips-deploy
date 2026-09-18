import SwiftUI

struct VerifiedBadge: View {
    var userType: UserType = .individual
    var size: CGFloat = 14

    private var fill: Color {
        switch userType {
        case .company:  return Color(red: 0xF5/255, green: 0xA6/255, blue: 0x23/255)
        case .individual, .club:
            return Color(red: 0x1D/255, green: 0x9B/255, blue: 0xF0/255)
        }
    }

    var body: some View {
        ZStack {
            Circle().fill(fill)
            Image(systemName: "checkmark")
                .font(.system(size: size * 0.55, weight: .heavy))
                .foregroundStyle(.white)
        }
        .frame(width: size, height: size)
        .accessibilityLabel("Verified")
    }
}

#Preview {
    HStack(spacing: 12) {
        VerifiedBadge(userType: .individual, size: 18)
        VerifiedBadge(userType: .company, size: 18)
        VerifiedBadge(userType: .club, size: 18)
    }
    .padding()
}
