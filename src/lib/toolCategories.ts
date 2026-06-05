/**
 * Lokips Web Network tool taxonomy
 * ---------------------------------
 * Mirrors the TAAFT.com "tasks" taxonomy so uploaders and filters share a
 * single vocabulary across the platform.
 *
 * Eight top-level groups, each holding the concrete "task" categories an
 * uploader picks from. The leaf strings are what gets stored on the tool —
 * keep them stable, since `tools.category` is filtered/queried on equality.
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
    ],
  },
  {
    group: 'Image & Design',
    tasks: [
      'Image Generation',
      'Image Editing',
      'Logo Design',
      'Art Generation',
      'Avatars & Profile Pictures',
      'Design Assistant (UI/UX)',
      'Background Removal',
      'Image Upscaling',
      '3D Modeling',
      'Interior Design',
      'Architecture',
      'Vector Graphics',
    ],
  },
  {
    group: 'Video & Audio',
    tasks: [
      'Video Generation',
      'Video Editing',
      'Text-To-Speech (TTS)',
      'Audio Editing',
      'Music Generation',
      'Transcriber (Speech-to-Text)',
      'Voice Cloning',
      'Podcast Production',
      'Subtitles & Captions',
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
      'Regex Generation',
      'API Integration',
      'Cybersecurity',
      'DevOps',
      'Testing & QA',
    ],
  },
  {
    group: 'Business & Marketing',
    tasks: [
      'SEO Optimization',
      'Social Media Management',
      'E-commerce Optimization',
      'Sales Outreach',
      'Customer Support (Chatbots)',
      'Human Resources & Recruiting',
      'Presentations & Pitch Decks',
      'Startup Tools',
      'Finance & Accounting',
      'Legal Document Analysis',
      'Meeting Summaries',
      'Market Research',
    ],
  },
  {
    group: 'Productivity & Data',
    tasks: [
      'Data Analysis',
      'Note Taking',
      'Task Management',
      'Spreadsheet Formulas (Excel/Sheets)',
      'Research Assistant',
      'Document Search (PDF Chat)',
      'Automation Workflows',
      'Memory & Knowledge Base',
      'Time Management',
      'Mind Mapping',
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
      'Exam Preparation',
      'Science & Research',
      'History & Geography',
    ],
  },
  {
    group: 'Personal & Lifestyle',
    tasks: [
      'Fitness Planning',
      'Travel Itineraries',
      'Recipe Generation',
      'Gaming',
      'Mental Health & Therapy',
      'Dating & Relationships',
      'Gift Ideas',
      'Astrology & Tarot',
      'Personal Finance',
      'Real Estate',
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
