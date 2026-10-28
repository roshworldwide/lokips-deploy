import Foundation
import UIKit

/// Lokips's own sites, in one place so a domain or a campaign tag changes
/// once. The legal pages live in `LegalLinks`.
enum AppLinks {
    /// The sister site the side menu's Developer Consult row opens. The UTM
    /// tags are how developerhelp sees where its visitors came from, so keep
    /// them on the link rather than stripping them.
    static let developerConsult = URL(
        string: "https://developerhelp.lokips.com/?utm_source=lokips_app&utm_medium=side_menu&utm_campaign=developer_consult"
    )!

    /// The Safari sheet's controls, in Lokips blue `#1565F0`.
    static let developerConsultTint = UIColor(red: 0x15 / 255, green: 0x65 / 255,
                                              blue: 0xF0 / 255, alpha: 1)
}
