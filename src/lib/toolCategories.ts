/**
 * Lokips Web Network tool taxonomy
 * ---------------------------------
 * Mirrors the TAAFT.com "tasks" taxonomy so uploaders and filters share a
 * single vocabulary across the platform.
 *
 * Eight top-level groups, each holding the concrete "task" categories an
 * uploader picks from. The leaf strings are what gets stored on the tool —
 * keep them stable, since `tools.category` is filtered/queried on equality.
 *
 * Updated for the 2026-09 tool-database overhaul (backend/scripts/audit): the
 * "Customer Support (Chatbots)" bucket that held ChatGPT next to Zendesk is
 * split into "General AI Assistants" + "Customer Support Automation",
 * "Automation Workflows" into "AI Agent Frameworks" / "No-Code Automation" /
 * "Personalization & CDP", Gaming → Game Development, Science & Research →
 * Research Assistant, Regex Generation → Code Assistant, and the 194
 * imported tools add the consumer / India-specific categories.
 * Mirrored in ios/…/ToolCategories.swift and android/…/ToolCategories.kt.
 */

export interface ToolCategoryGroup {
  /** Display label shown above the group in the select. */
  group: string;
  /** Leaf category values stored on a tool. */
  tasks: readonly string[];
}

export const TOOL_CATEGORY_GROUPS: readonly ToolCategoryGroup[] = [
  {
    group: 'Text & Writing',
    tasks: [
      'Copywriting',
      'Email Assistant',
      'Summarizer',
      'Paraphraser',
      'Storyteller',
      'Prompt Engineering',
      'Blog Writing',
      'Creative Writing',
      'Grammar Checker',
      'Translation',
      'Cover Letter Generator',
      'Script Writing',
      'AI Content Detection',
      'Journalling & Reflection',
    ],
  },
  {
    group: 'Image & Design',
    tasks: [
      'Image Generation',
      'Image Editing',
      'Logo & Branding',
      'Art Generation',
      'Avatars & Profile Pictures',
      'Design Assistant (UI/UX)',
      'Background Removal',
      'Image Upscaling',
      '3D Modeling',
      'Interior & Home Design',
      'Architecture',
      'Vector Graphics',
      'Visual Search',
      'Deepfake & Media Forensics',
    ],
  },
  {
    group: 'Video & Audio',
    tasks: [
      'Video Generation',
      'Video Editing',
      'Text-To-Speech (TTS)',
      'Speech-to-Text',
      'Audio Editing',
      'Music Generation',
      'Voice Cloning',
      'Podcast Production',
      'Subtitles & Captions',
      'Dubbing & Video Translation',
      'Animation',
      'Lip Syncing',
      'Audio Enhancement',
    ],
  },
  {
    group: 'Coding & IT (Development)',
    tasks: [
      'Code Assistant',
      'SQL & Database Queries',
      'Developer Tools',
      'Bug Fixing & Debugging',
      'Code Translation',
      'Website Builders',
      'App Builders (No-Code/Low-Code)',
      'AI Agent Frameworks',
      'API Integration',
      'Cybersecurity',
      'DevOps',
      'Testing & QA',
      'Online Safety & Privacy',
    ],
  },
  {
    group: 'Business & Marketing',
    tasks: [
      'SEO Optimization',
      'Social Media Management',
      'Email Marketing',
      'E-commerce Optimization',
      'Sales Outreach',
      'Customer Support Automation',
      'Personalization & CDP',
      'Human Resources & Recruiting',
      'Presentations & Pitch Decks',
      'Startup Tools',
      'Finance & Accounting',
      'Tax & Compliance (India)',
      'Legal Document Analysis',
      'Meeting Summaries',
      'Market Research',
      'Local Business & Retail',
      'Freelancing & Gig Work',
    ],
  },
  {
    group: 'Productivity & Data',
    tasks: [
      'General AI Assistants',
      'AI Search',
      'Browser Extensions',
      'Data Analysis',
      'Note Taking',
      'Task Management',
      'Spreadsheet Formulas (Excel/Sheets)',
      'Research Assistant',
      'Document Search (PDF Chat)',
      'No-Code Automation',
      'Memory & Knowledge Base',
      'Time Management',
      'Mind Mapping',
      'Whiteboards',
      'Productivity Launchers',
      'Accessibility',
    ],
  },
  {
    group: 'Education & Learning',
    tasks: [
      'Language Learning',
      'Course Creation',
      'Tutoring',
      'Flashcard Generation',
      'Math Solvers',
      'Exam Prep & Competitive Exams',
      'Education Tools',
      'Career & Job Search',
      'Indic Language AI',
      'Maps & Geography',
    ],
  },
  {
    group: 'Personal & Lifestyle',
    tasks: [
      'Fitness Planning',
      'Health & Medical',
      'Travel Itineraries',
      'Recipe Generation',
      'Game Development',
      'Mental Health & Therapy',
      'Dating & Relationships',
      'Gift Ideas',
      'Astrology & Tarot',
      'Personal Finance',
      'Personal Legal & Documents',
      'Shopping Assistants',
      'Real Estate',
      'Agriculture & Farming',
      'Elderly Care',
      'Government & Citizen Services',
    ],
  },
] as const;

/** Flat list of every leaf category, in taxonomy order. */
export const TOOL_CATEGORIES_FLAT: readonly string[] = TOOL_CATEGORY_GROUPS.flatMap(
  (g) => g.tasks,
);

/** Set used for cheap membership checks (form validation, filter chips). */
const TOOL_CATEGORIES_SET = new Set<string>(TOOL_CATEGORIES_FLAT);

/** True when `value` is a known TAAFT leaf category. */
export function isKnownToolCategory(value: string): boolean {
  return TOOL_CATEGORIES_SET.has(value);
}

/**
 * Default category shown when the publish form first opens. Picked because
 * it's the most common upload type on TAAFT.
 */
export const DEFAULT_TOOL_CATEGORY = 'Code Assistant';
