package com.lokips.android.ui.feature.tools

/**
 * Lokips Web Network tool taxonomy — Kotlin port of `src/lib/toolCategories.ts`.
 * Mirrors the TAAFT.com "tasks" taxonomy so uploaders + filters share one
 * vocabulary. The leaf strings are what gets stored on the tool
 * (`tool.category` is filtered/queried on equality) — keep them stable.
 */
data class ToolCategoryGroup(val group: String, val tasks: List<String>)

val TOOL_CATEGORY_GROUPS: List<ToolCategoryGroup> = listOf(
    ToolCategoryGroup(
        "Text & Writing",
        listOf(
            "Copywriting", "Email Assistant", "Summarizer", "Paraphraser", "Storyteller",
            "Prompt Engineering", "Blog Writing", "Creative Writing", "Grammar Checker",
            "Translation", "Cover Letter Generator", "Script Writing",
            "AI Content Detection", "Journalling & Reflection",
        ),
    ),
    ToolCategoryGroup(
        "Image & Design",
        listOf(
            "Image Generation", "Image Editing", "Logo & Branding", "Art Generation",
            "Avatars & Profile Pictures", "Design Assistant (UI/UX)", "Background Removal",
            "Image Upscaling", "3D Modeling", "Interior & Home Design", "Architecture",
            "Vector Graphics", "Visual Search", "Deepfake & Media Forensics",
        ),
    ),
    ToolCategoryGroup(
        "Video & Audio",
        listOf(
            "Video Generation", "Video Editing", "Text-To-Speech (TTS)", "Speech-to-Text",
            "Audio Editing", "Music Generation", "Voice Cloning", "Podcast Production",
            "Subtitles & Captions", "Dubbing & Video Translation", "Animation",
            "Lip Syncing", "Audio Enhancement",
        ),
    ),
    ToolCategoryGroup(
        "Coding & IT (Development)",
        listOf(
            "Code Assistant", "SQL & Database Queries", "Developer Tools",
            "Bug Fixing & Debugging", "Code Translation", "Website Builders",
            "App Builders (No-Code/Low-Code)", "AI Agent Frameworks", "API Integration",
            "Cybersecurity", "DevOps", "Testing & QA", "Online Safety & Privacy",
        ),
    ),
    ToolCategoryGroup(
        "Business & Marketing",
        listOf(
            "SEO Optimization", "Social Media Management", "Email Marketing",
            "E-commerce Optimization", "Sales Outreach", "Customer Support Automation",
            "Personalization & CDP", "Human Resources & Recruiting",
            "Presentations & Pitch Decks", "Startup Tools", "Finance & Accounting",
            "Tax & Compliance (India)", "Legal Document Analysis", "Meeting Summaries",
            "Market Research", "Local Business & Retail", "Freelancing & Gig Work",
        ),
    ),
    ToolCategoryGroup(
        "Productivity & Data",
        listOf(
            "General AI Assistants", "AI Search", "Browser Extensions", "Data Analysis",
            "Note Taking", "Task Management", "Spreadsheet Formulas (Excel/Sheets)",
            "Research Assistant", "Document Search (PDF Chat)", "No-Code Automation",
            "Memory & Knowledge Base", "Time Management", "Mind Mapping", "Whiteboards",
            "Productivity Launchers", "Accessibility",
        ),
    ),
    ToolCategoryGroup(
        "Education & Learning",
        listOf(
            "Language Learning", "Course Creation", "Tutoring", "Flashcard Generation",
            "Math Solvers", "Exam Prep & Competitive Exams", "Education Tools",
            "Career & Job Search", "Indic Language AI", "Maps & Geography",
        ),
    ),
    ToolCategoryGroup(
        "Personal & Lifestyle",
        listOf(
            "Fitness Planning", "Health & Medical", "Travel Itineraries",
            "Recipe Generation", "Game Development", "Mental Health & Therapy",
            "Dating & Relationships", "Gift Ideas", "Astrology & Tarot",
            "Personal Finance", "Personal Legal & Documents", "Shopping Assistants",
            "Real Estate", "Agriculture & Farming", "Elderly Care",
            "Government & Citizen Services",
        ),
    ),
)

/** Flat list of every leaf category, in taxonomy order. */
val TOOL_CATEGORIES_FLAT: List<String> = TOOL_CATEGORY_GROUPS.flatMap { it.tasks }

private val TOOL_CATEGORIES_SET: Set<String> = TOOL_CATEGORIES_FLAT.toSet()

/** True when [value] is a known TAAFT leaf category. */
fun isKnownToolCategory(value: String): Boolean = TOOL_CATEGORIES_SET.contains(value)

/** Default category shown when the publish form first opens. */
const val DEFAULT_TOOL_CATEGORY = "Code Assistant"

/** Marketplace filter list: 'All' + flat taxonomy + 'Other' (web `AI_CATEGORIES`). */
val AI_CATEGORIES: List<String> = listOf("All") + TOOL_CATEGORIES_FLAT + "Other"

/** The 8 fixed options the web Edit Tool page offers. */
val EDIT_TOOL_CATEGORIES: List<String> = listOf(
    "AI Tools", "Chatbots", "Code Assistants", "Image Generation",
    "Text Generation", "Data Analysis", "Productivity", "Other",
)
