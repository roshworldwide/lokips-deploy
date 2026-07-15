package com.lokips.android.data.model

/** A big-number stat on the service detail hero (web `ServiceStat`). */
data class ServiceStat(val value: String, val label: String)

/** A numbered "How It Works" step (web `ServiceStep`). */
data class ServiceStep(val title: String, val desc: String)

/** "Why Lokips?" Others-vs-Lokips comparison (web `ServiceComparison`). */
data class ServiceComparison(val others: List<String>, val lokips: List<String>)

/**
 * A bookable Lokips service (web `Services.tsx`, hardcoded client list). These
 * are physical/in-person services — payment is allowed under App Store 3.1.5(a).
 *
 * Not serializable — this is a hardcoded client-side list, never decoded from
 * the backend.
 */
data class LokipsService(
    val id: String,
    val name: String,
    val icon: String,
    val category: String,
    val price: Int,          // INR; 0 = free
    val priceNote: String,
    val responseTime: String,
    val tagline: String,
    val shortDesc: String,
    val problemText: String? = null,
    val solutionText: String? = null,
    val stats: List<ServiceStat> = emptyList(),
    val includes: List<String> = emptyList(),
    val comparison: ServiceComparison? = null,
    val steps: List<ServiceStep> = emptyList(),
) {
    val priceLabel: String
        get() = if (price <= 0) "FREE" else "₹${groupThousands(price)}"

    val ctaLabel: String
        get() = when {
            id == "srv-4" -> "Apply Now →"
            price <= 0 -> "Get Started →"
            else -> "Book Now →"
        }

    companion object {
        /**
         * "AI for Everyone" (srv-4) is a redirect, not an in-app detail: every
         * entry point opens this external site in the browser. Centralized here
         * so the destination is trivially changeable.
         */
        const val EDUCATION_URL = "https://education.lokips.com"

        /** Plain thousands grouping (e.g. 4999 → "4,999"), locale-independent. */
        private fun groupThousands(value: Int): String {
            val digits = value.toString()
            if (digits.length <= 3) return digits
            val sb = StringBuilder()
            val firstGroup = digits.length % 3
            if (firstGroup > 0) {
                sb.append(digits, 0, firstGroup)
            }
            var i = firstGroup
            while (i < digits.length) {
                if (sb.isNotEmpty()) sb.append(',')
                sb.append(digits, i, i + 3)
                i += 3
            }
            return sb.toString()
        }

        /** The exact 10 services from the web. */
        val all: List<LokipsService> = listOf(
            LokipsService(
                id = "srv-1",
                name = "Developer Consultation",
                icon = "💻",
                category = "Consultation",
                price = 199,
                priceNote = "per call",
                responseTime = "Callback in 5 min",
                tagline = "One call. One expert. Problem solved.",
                shortDesc = "One-click call to an experienced developer. Get bugs, errors, version issues solved in minutes — 10x cheaper than a freelancer.",
                problemText = """Developers waste hours on Stack Overflow and forums for one bug. Hiring a freelancer costs ₹5,000-15,000 per issue. A development company charges ₹25,000+ just for consultation. That's not affordable for students and indie builders.""",
                solutionText = """With Lokips, you get a callback from an experienced developer within 5 minutes. They screen-share with you, understand your problem, and solve it — live on the call. React bugs, Python errors, API failures, database issues — our developers have seen it all. One call. ₹199. Done.""",
                stats = listOf(
                    ServiceStat("5 min", "Callback time"),
                    ServiceStat("₹199", "Per session"),
                    ServiceStat("10x", "Cheaper than freelancers"),
                ),
                includes = listOf(
                    "Callback within 5 minutes from a senior developer",
                    "Live screen-sharing debug session",
                    "All major tech stacks — React, Python, Node, Flutter, Java, etc.",
                    "Solution summary sent after the call",
                    "No contracts — pay only when you need help",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Freelancer: ₹5,000-15,000 per issue",
                        "Dev company: ₹25,000+ for consultation",
                        "Wait 2-5 days for response",
                        "Hire someone for one bug? Overkill",
                    ),
                    lokips = listOf(
                        "Just ₹199 per call",
                        "Callback in 5 minutes",
                        "Expert solves it live with you",
                        "No commitment, no contract",
                    ),
                ),
                steps = listOf(
                    ServiceStep("""Click "Book Now"""", "Select Developer Consultation and describe your issue briefly."),
                    ServiceStep("Get a callback in 5 minutes", "An experienced developer calls you back and joins a screen-share."),
                    ServiceStep("Problem solved", "Debug together live. Get a solution summary after the call."),
                ),
            ),
            LokipsService(
                id = "srv-2",
                name = "Incorporation Certificate",
                icon = "📋",
                category = "Registration",
                price = 0,
                priceNote = "only govt fees apply",
                responseTime = "Process starts in 24 hrs",
                tagline = "Your project deserves to be a company. We make it free.",
                shortDesc = "Free incorporation certificate for Lokips users. We handle the paperwork — you only pay government fees. Turn your project into a company.",
                problemText = """CA firms charge ₹8,000-15,000 for company incorporation. Online services charge ₹5,000-10,000. For a developer turning a side project into a business, that's money better spent on building.""",
                solutionText = """Lokips handles your entire incorporation process — documentation, MCA filing, follow-up — completely free. You only pay what the government charges (fees and taxes). As a Lokips user, this is our loyalty benefit to help developers turn projects into registered companies, hassle-free.""",
                stats = listOf(
                    ServiceStat("₹0", "Service charge"),
                    ServiceStat("100%", "Paperwork handled"),
                    ServiceStat("24 hrs", "Process starts"),
                ),
                includes = listOf(
                    "Guidance on company type — Pvt Ltd, LLP, or OPC",
                    "Complete documentation preparation and review",
                    "Filing with Ministry of Corporate Affairs (MCA)",
                    "Follow-up until certificate is issued",
                    "Zero service charge — only government fees apply",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "CA firms: ₹8,000-15,000",
                        "Online services: ₹5,000-10,000",
                        "Hidden charges after initial quote",
                        "Weeks of back and forth",
                    ),
                    lokips = listOf(
                        "Completely FREE for Lokips users",
                        "Only mandatory govt fees",
                        "We handle all the paperwork",
                        "Process starts within 24 hours",
                    ),
                ),
                steps = listOf(
                    ServiceStep("""Click "Get Started"""", "Tell us your company name and type (Pvt Ltd, LLP, OPC)."),
                    ServiceStep("We prepare everything", "Our team handles documentation, drafting, and MCA filing."),
                    ServiceStep("You get your certificate", "Receive your incorporation certificate. You're officially a company."),
                ),
            ),
            LokipsService(
                id = "srv-3",
                name = "Startup Consultation",
                icon = "🚀",
                category = "Consultation",
                price = 1999,
                priceNote = "per session",
                responseTime = "First session in 48 hrs",
                tagline = "Honest guidance. No scams. No fake promises.",
                shortDesc = "Honest guidance for founders on compliance, audits, fundraising, and growth. No overpriced packages. No fake funding promises.",
                problemText = """Indian auditing companies sell overpriced compliance packages to non-finance founders at 2-3x the actual cost. They promise government-backed seed funding, charge heavy fees, and deliver nothing. Founders feel helpless because they don't know what GST, compliance, and audits should actually cost.""",
                solutionText = """Lokips Startup Consultation gives founders honest, practical guidance. We help you choose the right compliance partner without getting scammed, understand GST and filings in simple language, apply for government grants yourself for free, and navigate fundraising without paying someone lakhs for an introduction.""",
                stats = listOf(
                    ServiceStat("₹1,999", "Per session"),
                    ServiceStat("10x", "Cheaper than consultants"),
                    ServiceStat("0", "Fake promises"),
                ),
                includes = listOf(
                    "1:1 session with a startup advisor",
                    "Compliance partner evaluation — avoid scams",
                    "GST and filing basics in non-finance language",
                    "Government grant and scheme guidance — how to apply free",
                    "Fundraising strategy and investor approach planning",
                    "Follow-up support via Lokips messaging",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Startup consultants: ₹15,000-50,000",
                        "Fake seed funding promises",
                        "Overpriced compliance packages",
                        "Non-transparent pricing",
                    ),
                    lokips = listOf(
                        "Just ₹1,999 per session",
                        "Zero fake promises — honest advice only",
                        "Guide you to do it yourself when possible",
                        "Follow-up support included",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Book a session", "Tell us about your startup stage and what you need help with."),
                    ServiceStep("Meet your advisor", "1:1 video call with someone who's been through the startup journey."),
                    ServiceStep("Get a clear roadmap", "Walk away with actionable steps, not vague advice."),
                ),
            ),
            LokipsService(
                id = "srv-4",
                name = "AI for Everyone",
                icon = "🤖",
                category = "Courses",
                price = 4999,
                priceNote = "one-time fee",
                responseTime = "Access in 24 hrs",
                tagline = "Learn AI. Your way. For your career.",
                shortDesc = "Personalised AI course for students, working professionals, and business owners. Learn to implement AI in your career — your way.",
            ),
            LokipsService(
                id = "srv-5",
                name = "Mock Startup Pitch",
                icon = "🎤",
                category = "Consultation",
                price = 1499,
                priceNote = "per session",
                responseTime = "Scheduled in 48 hrs",
                tagline = "Practice before the real thing. Don't walk in unprepared.",
                shortDesc = "Practice your startup pitch with realistic investor simulation. Get detailed feedback on your deck and delivery.",
                problemText = """Most founders practice their pitch in front of a mirror or friends who say "looks great!" That doesn't prepare you for real investors who will challenge your numbers, question your moat, and push back on everything.""",
                solutionText = """We run a realistic mock pitch session with experienced evaluators who act like real investors. They'll grill you, challenge your ask, and give you detailed feedback on your deck, delivery, and how you handled tough questions. Fix your weak spots before the real meeting.""",
                stats = listOf(
                    ServiceStat("30 min", "Mock session"),
                    ServiceStat("₹1,499", "Per session"),
                    ServiceStat("100%", "Realistic Q&A"),
                ),
                includes = listOf(
                    "30-minute mock pitch with experienced evaluators",
                    "Realistic investor-style tough questions",
                    "Written feedback on deck, delivery, and Q&A",
                    "Pitch deck review and improvement suggestions",
                    "One follow-up call to review improvements",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Pitch coaches: ₹15,000-50,000",
                        "Generic feedback",
                        "No real investor perspective",
                        "Weeks of waiting",
                    ),
                    lokips = listOf(
                        "Just ₹1,499",
                        "Realistic investor simulation",
                        "Detailed written feedback",
                        "Session within 48 hours",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Book and share your deck", "Upload your pitch deck and tell us about your startup."),
                    ServiceStep("Mock pitch session", "30-minute realistic simulation with tough questions."),
                    ServiceStep("Get detailed feedback", "Written report on what worked, what didn't, and how to improve."),
                ),
            ),
            LokipsService(
                id = "srv-6",
                name = "A Day Before Interview",
                icon = "📝",
                category = "Interview",
                price = 999,
                priceNote = "per session",
                responseTime = "Same day if booked by 2 PM",
                tagline = "Interview tomorrow? We've got you.",
                shortDesc = "Personalised interview prep the day before your interview. Mock interview + resume review + strategy.",
                problemText = """You have an interview tomorrow. You're nervous. You've been grinding LeetCode but you don't know if it's enough. You don't know what format they use. Interview coaching costs ₹5,000-15,000 and requires weeks of booking.""",
                solutionText = """Book a session and get paired with a senior developer who knows your target company's interview format. Mock interview, resume review, system design walkthrough, DSA session, and tactical advice — all in one session, the day before your interview. Book before 2 PM, get the session same day.""",
                stats = listOf(
                    ServiceStat("₹999", "Per session"),
                    ServiceStat("Same day", "If booked by 2 PM"),
                    ServiceStat("1:1", "Personalised prep"),
                ),
                includes = listOf(
                    "Mock interview matching target company format",
                    "Resume review and quick improvements",
                    "System design walkthrough (if applicable)",
                    "DSA problem-solving session",
                    "Tactical advice for your specific company and role",
                    "Interview day checklist and confidence tips",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Interview coaching: ₹5,000-15,000",
                        "Requires weeks of advance booking",
                        "Generic preparation",
                        "No last-minute availability",
                    ),
                    lokips = listOf(
                        "Just ₹999",
                        "Same-day sessions available",
                        "Personalised to your target company",
                        "Mock interview + resume + strategy",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Book your session", "Tell us the company, role, and interview date."),
                    ServiceStep("Get matched with an expert", "A senior developer who knows your target company preps with you."),
                    ServiceStep("Walk in confident", "Mock interview done, resume polished, strategy clear. You're ready."),
                ),
            ),
        )

        fun byId(id: String): LokipsService? = all.firstOrNull { it.id == id }
    }
}
