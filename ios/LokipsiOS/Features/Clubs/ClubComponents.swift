import SwiftUI

/// Role pill shared by ClubDetailView / ClubAdminView member rows.
/// Mirrors Android `RoleBadge` (ClubAdminScreen.kt): owner purple `#AF52DE`,
/// admin brand blue, member hover/ink.
struct ClubRoleBadge: View {
    let role: ClubRole

    private var background: Color {
        switch role {
        case .owner: return Color(hex: 0xAF52DE).opacity(0.15)
        case .admin: return Color.lokipsBlue.opacity(0.15)
        case .member: return Color.lokipsHover
        }
    }

    private var foreground: Color {
        switch role {
        case .owner: return Color(hex: 0xAF52DE)
        case .admin: return Color.lokipsBlue
        case .member: return Color.lokipsInk
        }
    }

    var body: some View {
        Text(role.rawValue.capitalized)
            .font(LokipsFont.sans(11, .semibold))
            .foregroundStyle(foreground)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(background)
            .clipShape(Capsule())
    }
}

/// Activity dot color — mirrors Android `activityColor` (ClubsListScreen.kt).
func clubActivityColor(_ level: String?) -> Color {
    switch level {
    case "high": return Color(hex: 0x22C55E)
    case "medium": return Color(hex: 0xEAB308)
    default: return .lokipsMuted
    }
}
