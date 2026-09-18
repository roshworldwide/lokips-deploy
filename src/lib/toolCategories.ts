export interface ToolCategoryGroup {
  group: string;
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

export const TOOL_CATEGORIES_FLAT: readonly string[] = TOOL_CATEGORY_GROUPS.flatMap(
  (g) => g.tasks,
);

const TOOL_CATEGORIES_SET = new Set<string>(TOOL_CATEGORIES_FLAT);

export function isKnownToolCategory(value: string): boolean {
  return TOOL_CATEGORIES_SET.has(value);
}

export const DEFAULT_TOOL_CATEGORY = 'Code Assistant';
