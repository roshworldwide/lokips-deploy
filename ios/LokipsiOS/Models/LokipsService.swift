import Foundation

/// A big-number stat on the service detail hero (web `ServiceStat`).
struct ServiceStat: Hashable {
    let value: String
    let label: String
}

/// A numbered "How It Works" step (web `ServiceStep`).
struct ServiceStep: Hashable {
    let title: String
    let desc: String
}

/// "Why Lokips?" Others-vs-Lokips comparison (web `ServiceComparison`).
struct ServiceComparison: Hashable {
    let others: [String]
    let lokips: [String]
}

/// A bookable Lokips service (web `Services.tsx`, hardcoded client list). These
/// are physical/in-person services — payment is allowed under App Store 3.1.5(a).
///
/// Not decoded from the backend — this is a hardcoded client-side catalog.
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
    var problemText: String? = nil
    var solutionText: String? = nil
    var stats: [ServiceStat] = []
    var includes: [String] = []
    var comparison: ServiceComparison? = nil
    var steps: [ServiceStep] = []

    var priceLabel: String { price <= 0 ? "FREE" : "₹\(Self.groupThousands(price))" }

    var ctaLabel: String {
        if id == "srv-4" { return "Apply Now →" }
        return price <= 0 ? "Get Started →" : "Book Now →"
    }

    /// "AI for Everyone" (srv-4) is a redirect, not an in-app detail: every
    /// entry point opens this external site in the browser. Centralized here
    /// so the destination is trivially changeable.
    static let EDUCATION_URL = "https://education.lokips.com"

    /// "Developer Help" (srv-1) is a redirect like srv-4: every entry point
    /// opens this external site in the browser.
    static let DEVELOPER_HELP_URL = "https://developerhelp.lokips.com"

    /// Plain thousands grouping (e.g. 4999 → "4,999"), locale-independent.
    private static func groupThousands(_ value: Int) -> String {
        let digits = String(value)
        guard digits.count > 3 else { return digits }
        var out = ""
        let firstGroup = digits.count % 3
        var chars = Array(digits)
        var i = 0
        if firstGroup > 0 {
            out += String(chars[0..<firstGroup])
            i = firstGroup
        }
        while i < chars.count {
            if !out.isEmpty { out += "," }
            out += String(chars[i..<(i + 3)])
            i += 3
        }
        return out
    }

    /// The exact services from the web (mirrors Android `LokipsService.all`).
    static let all: [LokipsService] = [
        LokipsService(
            id: "srv-1",
            name: "Developer Help",
            icon: "💻",
            category: "Consultation",
            price: 199,
            priceNote: "per call",
            responseTime: "Callback in 5 min",
            tagline: "One call. One expert. Problem solved.",
            shortDesc: "One-click call to an experienced developer. Get bugs, errors, version issues solved in minutes — 10x cheaper than a freelancer.",
            problemText: "Developers waste hours on Stack Overflow and forums for one bug. Hiring a freelancer costs ₹5,000-15,000 per issue. A development company charges ₹25,000+ just for consultation. That's not affordable for students and indie builders.",
            solutionText: "With Lokips, you get a callback from an experienced developer within 5 minutes. They screen-share with you, understand your problem, and solve it — live on the call. React bugs, Python errors, API failures, database issues — our developers have seen it all. One call. ₹199. Done.",
            stats: [
                ServiceStat(value: "5 min", label: "Callback time"),
                ServiceStat(value: "₹199", label: "Per session"),
                ServiceStat(value: "10x", label: "Cheaper than freelancers"),
            ],
            includes: [
                "Callback within 5 minutes from a senior developer",
                "Live screen-sharing debug session",
                "All major tech stacks — React, Python, Node, Flutter, Java, etc.",
                "Solution summary sent after the call",
                "No contracts — pay only when you need help",
            ],
            comparison: ServiceComparison(
                others: [
                    "Freelancer: ₹5,000-15,000 per issue",
                    "Dev company: ₹25,000+ for consultation",
                    "Wait 2-5 days for response",
                    "Hire someone for one bug? Overkill",
                ],
                lokips: [
                    "Just ₹199 per call",
                    "Callback in 5 minutes",
                    "Expert solves it live with you",
                    "No commitment, no contract",
                ]
            ),
            steps: [
                ServiceStep(title: "Click \"Book Now\"", desc: "Select Developer Consultation and describe your issue briefly."),
                ServiceStep(title: "Get a callback in 5 minutes", desc: "An experienced developer calls you back and joins a screen-share."),
                ServiceStep(title: "Problem solved", desc: "Debug together live. Get a solution summary after the call."),
            ]
        ),
        LokipsService(
            id: "srv-2",
            name: "Incorporation Certificate",
            icon: "📋",
            category: "Registration",
            price: 0,
            priceNote: "only govt fees apply",
            responseTime: "Process starts in 24 hrs",
            tagline: "Your project deserves to be a company. We make it free.",
            shortDesc: "Free incorporation certificate for Lokips users. We handle the paperwork — you only pay government fees. Turn your project into a company.",
            problemText: "CA firms charge ₹8,000-15,000 for company incorporation. Online services charge ₹5,000-10,000. For a developer turning a side project into a business, that's money better spent on building.",
            solutionText: "Lokips handles your entire incorporation process — documentation, MCA filing, follow-up — completely free. You only pay what the government charges (fees and taxes). As a Lokips user, this is our loyalty benefit to help developers turn projects into registered companies, hassle-free.",
            stats: [
                ServiceStat(value: "₹0", label: "Service charge"),
                ServiceStat(value: "100%", label: "Paperwork handled"),
                ServiceStat(value: "24 hrs", label: "Process starts"),
            ],
            includes: [
                "Guidance on company type — Pvt Ltd, LLP, or OPC",
                "Complete documentation preparation and review",
                "Filing with Ministry of Corporate Affairs (MCA)",
                "Follow-up until certificate is issued",
                "Zero service charge — only government fees apply",
            ],
            comparison: ServiceComparison(
                others: [
                    "CA firms: ₹8,000-15,000",
                    "Online services: ₹5,000-10,000",
                    "Hidden charges after initial quote",
                    "Weeks of back and forth",
                ],
                lokips: [
                    "Completely FREE for Lokips users",
                    "Only mandatory govt fees",
                    "We handle all the paperwork",
                    "Process starts within 24 hours",
                ]
            ),
            steps: [
                ServiceStep(title: "Click \"Get Started\"", desc: "Tell us your company name and type (Pvt Ltd, LLP, OPC)."),
                ServiceStep(title: "We prepare everything", desc: "Our team handles documentation, drafting, and MCA filing."),
                ServiceStep(title: "You get your certificate", desc: "Receive your incorporation certificate. You're officially a company."),
            ]
        ),
        LokipsService(
            id: "srv-3",
            name: "Startup Consultation",
            icon: "🚀",
            category: "Consultation",
            price: 3999,
            priceNote: "per session",
            responseTime: "First session in 48 hrs",
            tagline: "Honest guidance. No scams. No fake promises.",
            shortDesc: "Honest guidance for founders on compliance, audits, fundraising, and growth. No overpriced packages. No fake funding promises.",
            problemText: "Indian auditing companies sell overpriced compliance packages to non-finance founders at 2-3x the actual cost. They promise government-backed seed funding, charge heavy fees, and deliver nothing. Founders feel helpless because they don't know what GST, compliance, and audits should actually cost.",
            solutionText: "Lokips Startup Consultation gives founders honest, practical guidance. We help you choose the right compliance partner without getting scammed, understand GST and filings in simple language, apply for government grants yourself for free, and navigate fundraising without paying someone lakhs for an introduction.",
            stats: [
                ServiceStat(value: "₹3,999", label: "Per session"),
                ServiceStat(value: "10x", label: "Cheaper than consultants"),
                ServiceStat(value: "0", label: "Fake promises"),
            ],
            includes: [
                "1:1 session with a startup advisor",
                "Compliance partner evaluation — avoid scams",
                "GST and filing basics in non-finance language",
                "Government grant and scheme guidance — how to apply free",
                "Fundraising strategy and investor approach planning",
                "Follow-up support via Lokips messaging",
            ],
            comparison: ServiceComparison(
                others: [
                    "Startup consultants: ₹15,000-50,000",
                    "Fake seed funding promises",
                    "Overpriced compliance packages",
                    "Non-transparent pricing",
                ],
                lokips: [
                    "Just ₹3,999 per session",
                    "Zero fake promises — honest advice only",
                    "Guide you to do it yourself when possible",
                    "Follow-up support included",
                ]
            ),
            steps: [
                ServiceStep(title: "Book a session", desc: "Tell us about your startup stage and what you need help with."),
                ServiceStep(title: "Meet your advisor", desc: "1:1 video call with someone who's been through the startup journey."),
                ServiceStep(title: "Get a clear roadmap", desc: "Walk away with actionable steps, not vague advice."),
            ]
        ),
        LokipsService(
            id: "srv-4",
            name: "AI for Everyone",
            icon: "🤖",
            category: "Courses",
            price: 4999,
            priceNote: "one-time fee",
            responseTime: "Access in 24 hrs",
            tagline: "Learn AI. Your way. For your career.",
            shortDesc: "Personalised AI course for students, working professionals, and business owners. Learn to implement AI in your career — your way."
        ),
        LokipsService(
            id: "srv-5",
            name: "Mock Startup Pitch",
            icon: "🎤",
            category: "Consultation",
            price: 1499,
            priceNote: "per session",
            responseTime: "Scheduled in 48 hrs",
            tagline: "Practice before the real thing. Don't walk in unprepared.",
            shortDesc: "Practice your startup pitch with realistic investor simulation. Get detailed feedback on your deck and delivery.",
            problemText: "Most founders practice their pitch in front of a mirror or friends who say \"looks great!\" That doesn't prepare you for real investors who will challenge your numbers, question your moat, and push back on everything.",
            solutionText: "We run a realistic mock pitch session with experienced evaluators who act like real investors. They'll grill you, challenge your ask, and give you detailed feedback on your deck, delivery, and how you handled tough questions. Fix your weak spots before the real meeting.",
            stats: [
                ServiceStat(value: "30 min", label: "Mock session"),
                ServiceStat(value: "₹1,499", label: "Per session"),
                ServiceStat(value: "100%", label: "Realistic Q&A"),
            ],
            includes: [
                "30-minute mock pitch with experienced evaluators",
                "Realistic investor-style tough questions",
                "Written feedback on deck, delivery, and Q&A",
                "Pitch deck review and improvement suggestions",
                "One follow-up call to review improvements",
            ],
            comparison: ServiceComparison(
                others: [
                    "Pitch coaches: ₹15,000-50,000",
                    "Generic feedback",
                    "No real investor perspective",
                    "Weeks of waiting",
                ],
                lokips: [
                    "Just ₹1,499",
                    "Realistic investor simulation",
                    "Detailed written feedback",
                    "Session within 48 hours",
                ]
            ),
            steps: [
                ServiceStep(title: "Book and share your deck", desc: "Upload your pitch deck and tell us about your startup."),
                ServiceStep(title: "Mock pitch session", desc: "30-minute realistic simulation with tough questions."),
                ServiceStep(title: "Get detailed feedback", desc: "Written report on what worked, what didn't, and how to improve."),
            ]
        ),
    ]

    static func byId(_ id: String) -> LokipsService? { all.first { $0.id == id } }
}
