package com.lokips.android.ui.feature.services

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.lokips.android.ui.components.LokipsPillButton
import com.lokips.android.ui.components.LokipsTextField
import com.lokips.android.ui.components.PillKind
import com.lokips.android.ui.theme.LokipsTheme
import com.lokips.android.ui.theme.LokipsType

private val AiBlue = Color(0xFF1D9BF0)
private val AiPurple = Color(0xFF7C3AED)
private val AiGreen = Color(0xFF059669)

private data class AiTrack(
    val key: String,
    val tabLabel: String,
    val emoji: String,
    val color: Color,
    val trackLabel: String,
    val title: String,
    val headline: String,
    val body: String,
    val calloutTitle: String,
    val calloutBg: Color,
    val calloutTextColor: Color,
    val calloutBullets: List<String>,
    val benefitsTitle: String,
    val benefits: List<String>,
    val closing: String,
    val applyLabel: String,
)

private val AI_TRACKS = listOf(
    AiTrack(
        key = "student",
        tabLabel = "For Students",
        emoji = "🎓",
        color = AiBlue,
        trackLabel = "Track 1",
        title = "For Students",
        headline = "AI will transform your career — whether you're in engineering, medicine, law, arts, or anything in between.",
        body = "The job market is shifting faster than textbooks can keep up. By the time you graduate, AI will be the #1 skill that separates those who get hired from those who don't. It doesn't matter what you study — a doctor who uses AI diagnoses better, a lawyer who uses AI researches faster, a designer who uses AI creates more. The field doesn't matter. AI matters everywhere.",
        calloutTitle = "⚠️ What happens if you fall behind?",
        calloutBg = Color(0xFFFFF9EC),
        calloutTextColor = Color(0xFF92400E),
        calloutBullets = listOf(
            "Classmates who learn AI will get hired first — regardless of grades.",
            "Companies are already filtering candidates who can work with AI tools.",
            "Those who adapt early will earn 2–5x more in the same field.",
        ),
        benefitsTitle = "How Lokips makes the difference:",
        benefits = listOf(
            "We don't teach generic AI — we teach AI relevant to YOUR career path",
            "Whether you're a future doctor, coder, or architect, we personalise your learning",
            "Hands-on, practical — not lectures and theory",
            "Our mentors are real professionals using AI in your chosen field daily",
            "Finish with a portfolio of actual AI-powered projects on your CV",
        ),
        closing = "Students who apply AI in their career consistently outperform those who don't. Your future self will thank you for starting today. Don't be the last one in your batch to figure this out.",
        applyLabel = "Apply as Student →",
    ),
    AiTrack(
        key = "professional",
        tabLabel = "For Professionals",
        emoji = "💼",
        color = AiPurple,
        trackLabel = "Track 2",
        title = "For Working Professionals",
        headline = "Spend 10 hours a week on tasks AI can do in 10 minutes. Work smarter, not harder.",
        body = "Your job is more demanding than ever. Deadlines, meetings, reports, emails — and your company expects more with fewer resources. AI can silently handle your most time-consuming tasks, giving you hours back every day. The professionals who master AI first will get promoted faster, manage more with less stress, and become indispensable to their organisation.",
        calloutTitle = "💡 What AI can do for your workday:",
        calloutBg = Color(0xFFF5F3FF),
        calloutTextColor = Color(0xFF4C1D95),
        calloutBullets = listOf(
            "Draft emails, reports, and presentations in seconds",
            "Analyse data and generate insights without knowing Excel formulas",
            "Automate repetitive tasks that drain hours of your day",
            "Research any topic faster than any intern ever could",
            "Prepare for meetings, interviews, and pitches in minutes",
        ),
        benefitsTitle = "Why Lokips is different for professionals:",
        benefits = listOf(
            "We study YOUR industry and YOUR role before building your learning path",
            "No generic AI theory — only practical tools relevant to what you do daily",
            "Learn at your own pace — evenings, weekends, lunch breaks",
            "Our AI toolkit is curated for your specific corporate function",
            "You'll see results in your work from the very first week",
        ),
        closing = "The companies that don't adapt to AI will be disrupted. The professionals who don't adapt will be replaced. Be the person in your team who makes their colleagues ask, \"How do you get so much done?\"",
        applyLabel = "Apply as Professional →",
    ),
    AiTrack(
        key = "business",
        tabLabel = "For Business",
        emoji = "🏢",
        color = AiGreen,
        trackLabel = "Track 3",
        title = "For Business Owners",
        headline = "AI can do what a 5-person team does — at the cost of a software subscription.",
        body = "Running a business means you're constantly doing more with less. Marketing, customer support, operations, finance — there's always more to do than hours in the day. AI can transform every department of your business: automate customer queries, generate marketing content, analyse your sales data, streamline operations, and free you up to focus on growth. Businesses that adopt AI early will outpace competitors who don't.",
        calloutTitle = "🚀 What AI can transform in your business:",
        calloutBg = Color(0xFFECFDF5),
        calloutTextColor = Color(0xFF065F46),
        calloutBullets = listOf(
            "Customer support — AI chatbots handle 80% of routine queries 24/7",
            "Marketing — generate ad copy, social posts, and email campaigns in minutes",
            "Sales — AI-powered lead scoring and personalised follow-ups",
            "Operations — automate invoicing, scheduling, and reporting",
            "Hiring — AI screens resumes and ranks candidates faster and better",
        ),
        benefitsTitle = "How Lokips personalises AI training for your business:",
        benefits = listOf(
            "We understand your business model, industry, and team before we begin",
            "We identify the 3–5 AI tools that will give you the biggest ROI immediately",
            "We train you and your team — not just give you a list of tools",
            "You get an AI implementation roadmap specific to your business",
            "Ongoing support as your business evolves and AI capabilities grow",
        ),
        closing = "Every month you delay AI adoption is a month your AI-empowered competitors grow ahead of you. The businesses that win the next decade are the ones that start their AI journey today.",
        applyLabel = "Apply as Business Owner →",
    ),
)

/**
 * AI for Everyone (srv-4) — 3-tab marketing section with per-track Apply buttons.
 * Mirror of web `AiForEveryoneSection`. [onApply] fires with the track key
 * ("student"/"professional"/"business") to open its application sheet.
 */
@Composable
internal fun AiForEveryoneSection(
    onApply: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LokipsTheme.colors
    var active by remember { mutableStateOf("student") }
    val track = AI_TRACKS.first { it.key == active }

    Column(modifier) {
        // Tab selector (horizontal scroll).
        Row(
            modifier = Modifier
                .horizontalScroll(rememberScrollState()),
        ) {
            AI_TRACKS.forEach { t ->
                val on = t.key == active
                Column(
                    modifier = Modifier
                        .clickable { active = t.key }
                        .padding(horizontal = 20.dp, vertical = 14.dp),
                ) {
                    Text(
                        "${t.emoji} ${t.tabLabel}",
                        style = LokipsType.sans(13, FontWeight.Bold),
                        color = if (on) t.color else colors.muted,
                    )
                    Box(
                        Modifier
                            .padding(top = 10.dp)
                            .size(width = 40.dp, height = 3.dp)
                            .background(if (on) t.color else Color.Transparent),
                    )
                }
            }
        }
        HorizontalDivider(color = colors.border)

        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Track header.
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    Modifier.size(40.dp).clip(CircleShape).background(colors.surface),
                    contentAlignment = Alignment.Center,
                ) { Text(track.emoji, style = LokipsType.sans(20)) }
                Column {
                    Text(track.trackLabel.uppercase(), style = LokipsType.sans(11, FontWeight.Bold), color = track.color)
                    Text(track.title, style = LokipsType.sans(20, FontWeight.Bold), color = colors.ink)
                }
            }

            Text(track.headline, style = LokipsType.sans(16, FontWeight.Bold), color = colors.ink)
            Text(track.body, style = LokipsType.sans(14), color = colors.muted)

            // Callout box.
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(track.calloutBg)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(track.calloutTitle, style = LokipsType.sans(13, FontWeight.Bold), color = track.calloutTextColor)
                track.calloutBullets.forEach {
                    Text("•  $it", style = LokipsType.sans(14), color = track.calloutTextColor)
                }
            }

            Text(track.benefitsTitle, style = LokipsType.sans(14, FontWeight.Bold), color = colors.ink)
            track.benefits.forEach {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("✓", style = LokipsType.sans(14, FontWeight.Bold), color = track.color)
                    Text(it, style = LokipsType.sans(14), color = colors.ink)
                }
            }

            Text(track.closing, style = LokipsType.sans(14), color = colors.muted)

            LokipsPillButton(
                text = track.applyLabel,
                onClick = { onApply(track.key) },
                kind = PillKind.FILLED,
            )
            Text("Free to apply • No payment required now", style = LokipsType.sans(12), color = colors.muted)
        }
    }
}

// ─── Option lists for the AI application sheets ──────────────────────────────
private val ACADEMIC_LEVELS = listOf(
    "High School Student (Class 9–12)", "Undergraduate (UG)", "Postgraduate (PG)",
    "Diploma / Polytechnic", "Doctoral (PhD)",
)
private val CAREER_PATHS = listOf(
    "Software Engineer / Developer", "Doctor / Medical Professional", "Lawyer / Legal Professional",
    "Architect / Civil Engineer", "Teacher / Educator", "Chartered Accountant / Finance",
    "Entrepreneur / Business Owner", "Graphic Designer / Creative", "Mechanical / Electrical Engineer",
    "Data Scientist / Analyst", "Marketing / Digital Marketing", "Journalist / Content Creator",
    "Pilot / Aerospace", "Nurse / Healthcare Worker", "Psychologist / Counsellor",
    "Fashion Designer", "Film / Media Professional", "Government / Civil Services (IAS/IPS/IFS)",
    "HR / Management", "Research Scientist", "Not sure yet — exploring options", "Other",
)
private val STUDENT_STREAMS = listOf(
    "Engineering (B.Tech / B.E.)", "Medical (MBBS / BDS / BAMS)", "Architecture",
    "Computer Science / IT", "Commerce (B.Com / CA / CS)", "Arts & Humanities",
    "Science (B.Sc)", "Law (LLB)", "Management (BBA / MBA)", "Pharmacy",
    "Education (B.Ed)", "Agriculture", "Design (Fashion / Graphic / Interior)",
    "Media & Journalism", "Aerospace / Aviation", "Fine Arts / Performing Arts",
    "Psychology", "Hotel Management / Hospitality", "Other",
)
private val TEAM_SIZES = listOf(
    "Solo (just me)", "2–5 people", "6–15 people", "16–50 people", "50+ people",
)

/** Track-specific application sheet for AI for Everyone (srv-4). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AiTrackSheet(
    track: String,
    vm: ServiceDetailViewModel,
    onDismiss: () -> Unit,
    onBooked: () -> Unit,
) {
    val colors = LokipsTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val ui by vm.ui.collectAsStateWithLifecycle()

    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var academicLevel by remember { mutableStateOf(ACADEMIC_LEVELS[0]) }
    var schoolCollege by remember { mutableStateOf("") }
    var stateUT by remember { mutableStateOf(ServiceForms.states[13]) }
    var city by remember { mutableStateOf("") }
    var pincode by remember { mutableStateOf("") }
    var careerPath by remember { mutableStateOf(CAREER_PATHS[0]) }
    var stream by remember { mutableStateOf(STUDENT_STREAMS[0]) }
    var wantsToBe by remember { mutableStateOf("") }
    var industry by remember { mutableStateOf(ServiceForms.industries[0]) }
    var workingAs by remember { mutableStateOf("") }
    var businessName by remember { mutableStateOf("") }
    var teamSize by remember { mutableStateOf(TEAM_SIZES[0]) }

    val heading = when (track) {
        "student" -> "Student Application"
        "professional" -> "Professional Application"
        else -> "Business Owner Application"
    }
    val subheading = when (track) {
        "student" -> "AI for Everyone — Student Track"
        "professional" -> "AI for Everyone — Working Professionals Track"
        else -> "AI for Everyone — Business Owners Track"
    }
    val canSubmit = name.trim().isNotEmpty() && !ui.isSubmitting
    val isHighSchool = academicLevel == "High School Student (Class 9–12)"

    fun submit() {
        val form = linkedMapOf("plan" to track, "name" to name, "phone" to phone)
        when (track) {
            "student" -> {
                form["academicLevel"] = academicLevel; form["schoolCollegeName"] = schoolCollege
                form["state"] = stateUT; form["city"] = city; form["pincode"] = pincode
                if (isHighSchool) form["careerPath"] = careerPath
                else { form["stream"] = stream; form["wantsToBe"] = wantsToBe }
            }
            "professional" -> {
                form["industry"] = industry; form["state"] = stateUT
                form["city"] = city; form["pincode"] = pincode; form["workingAs"] = workingAs
            }
            else -> {
                form["businessName"] = businessName; form["industry"] = industry
                form["state"] = stateUT; form["city"] = city; form["pincode"] = pincode
                form["teamSize"] = teamSize
            }
        }
        vm.book("srv-4", form, onBooked)
    }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = colors.background) {
        Column(
            modifier = Modifier
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(heading, style = LokipsType.sans(18, FontWeight.Bold), color = colors.ink)
                    Text(subheading, style = LokipsType.sans(12), color = colors.muted)
                }
                Text(
                    "Submit",
                    style = LokipsType.sans(16, FontWeight.Bold),
                    color = if (canSubmit) AiBlue else colors.muted,
                    modifier = Modifier.clickable(enabled = canSubmit) { submit() },
                )
            }

            LabeledField(if (track == "business") "Your Name" else "Full Name") {
                LokipsTextField(name, { name = it }, placeholder = "Your full name")
            }
            LabeledField("Phone Number") { LokipsTextField(phone, { phone = it }, placeholder = "+91 XXXXXXXXXX") }

            when (track) {
                "student" -> {
                    PickerField("Academic Level", academicLevel, ACADEMIC_LEVELS) { academicLevel = it }
                    LabeledField("School / College Name") { LokipsTextField(schoolCollege, { schoolCollege = it }, placeholder = "e.g. St. Xavier's College") }
                    PickerField("State / Union Territory", stateUT, ServiceForms.states) { stateUT = it }
                    LabeledField("City") { LokipsTextField(city, { city = it }, placeholder = "Mumbai") }
                    LabeledField("Pincode") { LokipsTextField(pincode, { pincode = it.filter(Char::isDigit).take(6) }, placeholder = "400031") }
                    if (isHighSchool) {
                        PickerField("What do you want to become?", careerPath, CAREER_PATHS) { careerPath = it }
                    } else {
                        PickerField("Stream / Course", stream, STUDENT_STREAMS) { stream = it }
                        LabeledField("What do you want to become in life?") {
                            LokipsTextField(wantsToBe, { wantsToBe = it }, placeholder = "e.g. AI researcher, Product Manager, Entrepreneur…")
                        }
                    }
                }
                "professional" -> {
                    PickerField("Current Industry", industry, ServiceForms.industries) { industry = it }
                    PickerField("State / Union Territory", stateUT, ServiceForms.states) { stateUT = it }
                    LabeledField("City") { LokipsTextField(city, { city = it }, placeholder = "Mumbai") }
                    LabeledField("Pincode") { LokipsTextField(pincode, { pincode = it.filter(Char::isDigit).take(6) }, placeholder = "400031") }
                    LabeledField("Working As", "Your current job title or role") { LokipsTextField(workingAs, { workingAs = it }, placeholder = "Software Engineer") }
                }
                else -> {
                    LabeledField("Business Name") { LokipsTextField(businessName, { businessName = it }, placeholder = "e.g. Sharma Traders Pvt Ltd") }
                    PickerField("Business Industry", industry, ServiceForms.industries) { industry = it }
                    PickerField("State / Union Territory", stateUT, ServiceForms.states) { stateUT = it }
                    LabeledField("City") { LokipsTextField(city, { city = it }, placeholder = "Mumbai") }
                    LabeledField("Pincode") { LokipsTextField(pincode, { pincode = it.filter(Char::isDigit).take(6) }, placeholder = "400031") }
                    PickerField("Team Size (optional)", teamSize, TEAM_SIZES) { teamSize = it }
                }
            }

            Text("No payment now • Our team will contact you within 24–48 hours", style = LokipsType.sans(12), color = colors.muted)
        }
    }
}
