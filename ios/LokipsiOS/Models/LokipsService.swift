import Foundation

/// A bookable Lokips service (web `Services.tsx`, hardcoded client list). These
/// are physical/in-person services — payment is allowed under App Store 3.1.5(a).
struct LokipsService: Identifiable, Hashable {
    let id: String
    let name: String
    let icon: String
    let category: String
    let price: Int          // INR; 0 = free
    let priceNote: String
    let responseTime: String
    let tagline: String
    let shortDesc: String

    var priceLabel: String { price <= 0 ? "FREE" : "₹\(price.formatted())" }
    var ctaLabel: String { price <= 0 ? "Get Started →" : "Book Now →" }

    /// The exact 10 services from the web.
    static let all: [LokipsService] = [
        .init(id: "srv-1", name: "Developer Consultation", icon: "💻", category: "Consultation", price: 199, priceNote: "per call", responseTime: "Callback in 5 min", tagline: "One call. One expert. Problem solved.", shortDesc: "One-click call to an experienced developer. Get bugs, errors, version issues solved in minutes — 10x cheaper than a freelancer."),
        .init(id: "srv-2", name: "Incorporation Certificate", icon: "📋", category: "Registration", price: 0, priceNote: "only govt fees apply", responseTime: "Process starts in 24 hrs", tagline: "Your project deserves to be a company. We make it free.", shortDesc: "Free incorporation certificate for Lokips users. We handle the paperwork — you only pay government fees. Turn your project into a company."),
        .init(id: "srv-3", name: "Startup Consultation", icon: "🚀", category: "Consultation", price: 1999, priceNote: "per session", responseTime: "First session in 48 hrs", tagline: "Honest guidance. No scams. No fake promises.", shortDesc: "Honest guidance for founders on compliance, audits, fundraising, and growth. No overpriced packages. No fake funding promises."),
        .init(id: "srv-4", name: "AI for Everyone", icon: "🤖", category: "Courses", price: 4999, priceNote: "one-time fee", responseTime: "Access in 24 hrs", tagline: "Learn AI. Your way. For your career.", shortDesc: "Personalised AI course for students, working professionals, and business owners. Learn to implement AI in your career — your way."),
        .init(id: "srv-5", name: "Mock Startup Pitch", icon: "🎤", category: "Consultation", price: 1499, priceNote: "per session", responseTime: "Scheduled in 48 hrs", tagline: "Practice your pitch with realistic investor simulation.", shortDesc: "Practice your startup pitch with realistic investor simulation. Get detailed feedback on your deck and delivery."),
        .init(id: "srv-6", name: "A Day Before Interview", icon: "📝", category: "Interview", price: 999, priceNote: "per session", responseTime: "Same day if booked by 2 PM", tagline: "Personalised interview prep — right when you need it.", shortDesc: "Personalised interview prep the day before your interview. Mock interview + resume review + strategy."),
        .init(id: "srv-7", name: "Pitch Your Project", icon: "💡", category: "Consultation", price: 4999, priceNote: "per pitch facilitation", responseTime: "Facilitation in 7 days", tagline: "Your project deserves to be seen by real investors.", shortDesc: "We facilitate your pitch to real investors. Guaranteed feedback — 10x cheaper than what others charge."),
        .init(id: "srv-8", name: "Full Stack Web Development", icon: "🌐", category: "Development", price: 4999, priceNote: "starting price", responseTime: "Kickoff in 3 days", tagline: "Your web app. Built fast. Built right. Built affordable.", shortDesc: "End-to-end web application development. Frontend + backend + deployment."),
        .init(id: "srv-9", name: "Android / iOS Development", icon: "📱", category: "Development", price: 7999, priceNote: "starting price", responseTime: "Kickoff in 3 days", tagline: "Your mobile app. Both platforms. One team.", shortDesc: "Professional mobile app development for Android and iOS. Cross-platform or native."),
        .init(id: "srv-10", name: "Mental Health Consultation", icon: "🧠", category: "Consultation", price: 10, priceNote: "per session", responseTime: "Session in 24 hrs", tagline: "Your mind matters as much as your code.", shortDesc: "Confidential mental health support for tech professionals. Counsellors who understand burnout and startup pressure."),
    ]

    static func byId(_ id: String) -> LokipsService? { all.first { $0.id == id } }
}
