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
            LokipsService(
                id = "srv-7",
                name = "Pitch Your Project",
                icon = "💡",
                category = "Consultation",
                price = 4999,
                priceNote = "per pitch facilitation",
                responseTime = "Facilitation in 7 days",
                tagline = "Your project deserves to be seen by real investors.",
                shortDesc = "We facilitate your pitch to real investors. Guaranteed feedback — 10x cheaper than what others charge.",
                problemText = """Indian companies charge ₹50,000-2,00,000 for pitching opportunities. They promise investor meetings, take your money, and often deliver nothing. Great projects die because founders can't afford to pitch them.""",
                solutionText = """Lokips reviews your project, helps prepare pitch materials, and facilitates introductions to investors in our network who match your domain. Every pitch gets guaranteed written feedback — whether they invest or not. No ghosting. No empty promises. ₹4,999 — that's 10x-40x cheaper.""",
                stats = listOf(
                    ServiceStat("₹4,999", "Total cost"),
                    ServiceStat("100%", "Guaranteed feedback"),
                    ServiceStat("7 days", "Facilitation time"),
                ),
                includes = listOf(
                    "Project review and pitch material preparation",
                    "Introduction to relevant investors from Lokips network",
                    "Pitch facilitation and scheduling",
                    "Guaranteed written feedback from investors",
                    "Follow-up support for investor discussions",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Pitch facilitation: ₹50,000-2,00,000",
                        "No guarantee of feedback",
                        "Often deliver nothing",
                        "Scam-heavy industry",
                    ),
                    lokips = listOf(
                        "Just ₹4,999",
                        "Guaranteed written feedback",
                        "Real investor introductions",
                        "Follow-up support included",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Submit your project", "Share your project details and what kind of investor you're looking for."),
                    ServiceStep("We prepare and match", "Our team reviews your pitch and identifies matching investors."),
                    ServiceStep("Pitch and get feedback", "Present to investors. Get guaranteed feedback regardless of outcome."),
                ),
            ),
            LokipsService(
                id = "srv-8",
                name = "Full Stack Web Development",
                icon = "🌐",
                category = "Development",
                price = 4999,
                priceNote = "starting price",
                responseTime = "Kickoff in 3 days",
                tagline = "Your web app. Built fast. Built right. Built affordable.",
                shortDesc = "End-to-end web application development. Frontend + backend + deployment.",
                problemText = """Hiring a web development agency costs ₹2-10 lakhs. Freelancers are unreliable and disappear halfway. Building it yourself takes months when you should focus on your business.""",
                solutionText = """Lokips developers build your web application end-to-end — frontend, backend, database, deployment. Modern tech stacks, milestone-based delivery, regular updates, and 30 days post-launch support. Professional quality at startup-friendly pricing.""",
                stats = listOf(
                    ServiceStat("₹4,999", "Starting price"),
                    ServiceStat("3 days", "Project kickoff"),
                    ServiceStat("30 days", "Post-launch support"),
                ),
                includes = listOf(
                    "Requirements analysis and project scoping",
                    "UI/UX design and wireframing",
                    "Frontend — React, Next.js, Vue",
                    "Backend — Node.js, Python, Java",
                    "Database design and setup",
                    "Deployment and hosting configuration",
                    "30 days post-launch support",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Agencies: ₹2-10 lakhs",
                        "Freelancers: unreliable, disappear",
                        "No milestone tracking",
                        "Weeks of miscommunication",
                    ),
                    lokips = listOf(
                        "Starting ₹4,999",
                        "Milestone-based delivery",
                        "Regular progress updates",
                        "30 days free support after launch",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Share your requirements", "Tell us what you want to build — features, design inspiration, timeline."),
                    ServiceStep("Get a scope and quote", "We define milestones, timeline, and final pricing."),
                    ServiceStep("We build, you review", "Regular updates at each milestone. You review and approve before we proceed."),
                ),
            ),
            LokipsService(
                id = "srv-9",
                name = "Android / iOS Development",
                icon = "📱",
                category = "Development",
                price = 7999,
                priceNote = "starting price",
                responseTime = "Kickoff in 3 days",
                tagline = "Your mobile app. Both platforms. One team.",
                shortDesc = "Professional mobile app development for Android and iOS. Cross-platform or native.",
                problemText = """Mobile app agencies charge ₹5-20 lakhs. Freelancers take months and vanish. You need an app for your business but the cost is prohibitive for early-stage startups.""",
                solutionText = """Lokips mobile developers build your Android and iOS app using React Native or Flutter for cross-platform efficiency. From concept to App Store and Play Store deployment — transparent pricing, milestone delivery, and 30 days support.""",
                stats = listOf(
                    ServiceStat("₹7,999", "Starting price"),
                    ServiceStat("2", "Platforms (iOS + Android)"),
                    ServiceStat("30 days", "Post-launch support"),
                ),
                includes = listOf(
                    "Requirements analysis and feature scoping",
                    "UI/UX design for mobile",
                    "Cross-platform or native development",
                    "Backend API development and integration",
                    "App Store and Play Store deployment",
                    "Push notifications and analytics setup",
                    "30 days post-launch support",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Agencies: ₹5-20 lakhs",
                        "Freelancers: unreliable",
                        "Separate iOS and Android teams",
                        "No post-launch support",
                    ),
                    lokips = listOf(
                        "Starting ₹7,999",
                        "Both platforms, one codebase",
                        "Milestone-based delivery",
                        "30 days free support",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Share your app idea", "Features, target users, design references, timeline."),
                    ServiceStep("Scope and quote", "We define what gets built, when, and for how much."),
                    ServiceStep("Build, test, launch", "Regular milestone updates. We deploy to both app stores."),
                ),
            ),
            LokipsService(
                id = "srv-10",
                name = "Mental Health Consultation",
                icon = "🧠",
                category = "Consultation",
                price = 10,
                priceNote = "per session",
                responseTime = "Session in 24 hrs",
                tagline = "Your mind matters as much as your code.",
                shortDesc = "Confidential mental health support for tech professionals. Counsellors who understand burnout and startup pressure.",
                problemText = """Tech is high-pressure. Deadlines, bugs that won't fix, funding that doesn't come. Burnout, anxiety, and imposter syndrome are occupational hazards — not weakness. Regular therapy costs ₹2,000-5,000 per session and most therapists don't understand tech culture.""",
                solutionText = """Lokips Mental Health Consultation connects you with professional counsellors who understand the tech and startup world. They've worked with developers, founders, and tech professionals. Confidential. Non-judgmental. Contextual. ₹10 — because mental health shouldn't be a luxury.""",
                stats = listOf(
                    ServiceStat("₹10", "Per session"),
                    ServiceStat("45 min", "Session length"),
                    ServiceStat("100%", "Confidential"),
                ),
                includes = listOf(
                    "45-minute confidential consultation",
                    "Counsellor experienced with tech professionals",
                    "Burnout, anxiety, stress, and work-life support",
                    "Coping strategies and resources",
                    "Option for recurring sessions",
                ),
                comparison = ServiceComparison(
                    others = listOf(
                        "Therapy: ₹2,000-5,000 per session",
                        "Therapists don't understand tech",
                        "Long wait times",
                        "Stigma around seeking help",
                    ),
                    lokips = listOf(
                        "Just ₹10",
                        "Counsellors who understand tech",
                        "Session within 24 hours",
                        "Zero stigma. We've all been there.",
                    ),
                ),
                steps = listOf(
                    ServiceStep("Book a session", "Choose a time. Everything is confidential."),
                    ServiceStep("Talk to someone who gets it", "45-minute session with a counsellor who understands tech."),
                    ServiceStep("Feel better. Build better.", "Get coping strategies. Book recurring sessions if you need them."),
                ),
            ),
        )

        fun byId(id: String): LokipsService? = all.firstOrNull { it.id == id }
    }
}
