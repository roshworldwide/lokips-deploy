import { AITool } from './index';

// ========== BUILD SUGGESTIONS LIST ==========
export function buildSuggestionsList(tools: AITool[]): string[] {
  const suggestions = new Set<string>();
  
  tools.forEach(tool => {
    // Add tool names
    if (tool.name) suggestions.add(tool.name);
    
    // Add categories
    if (tool.category) suggestions.add(tool.category);
    
    // Add tags
    if (Array.isArray(tool.tags)) {
      tool.tags.forEach(tag => suggestions.add(tag));
    }
  });
  
  // Add common search phrases people might type
  const commonSearches = [
    'Text to Speech', 'Speech to Text', 'Image Generation',
    'Image Editing', 'Video Editing', 'Code Generation',
    'Chatbot', 'Translation', 'NLP', 'Computer Vision',
    'Data Analysis', 'Machine Learning', 'Deep Learning',
    'Voice Clone', 'Remove Background', 'Logo Design',
    'Resume Builder', 'Email Writer', 'SEO Tools',
    'PDF Tools', 'Presentation Maker', 'Music Generation',
    'Face Detection', 'Object Detection', 'Summarizer',
    'Grammar Checker', 'Web Scraper', 'API Builder',
    'Database Tools', 'Security Scanner', '3D Modeling',
    'Game Development', 'Mobile App Builder', 'Automation',
    'Blockchain Tools', 'Cloud Computing', 'DevOps',
    'UI/UX Design', 'Graphic Design', 'Audio Editor',
    'Subtitle Generator', 'OCR Scanner', 'AI Assistant',
    'Fine Tuning', 'Model Training', 'Vector Database',
    'Knowledge Base', 'Document Processing', 'Spreadsheet AI',
  ];
  commonSearches.forEach(s => suggestions.add(s));
  
  return Array.from(suggestions);
}

// ========== GET AUTOCOMPLETE SUGGESTIONS ==========
export function getAutocompleteSuggestions(
  query: string,
  allSuggestions: string[],
  maxResults: number = 8
): string[] {
  if (!query || query.trim().length === 0) return [];
  
  const lower = query.toLowerCase().trim();
  
  // Priority 1: Starts with the query (like Google — these appear first)
  const startsWith = allSuggestions.filter(s =>
    s.toLowerCase().startsWith(lower)
  );
  
  // Priority 2: Contains the query anywhere
  const contains = allSuggestions.filter(s =>
    s.toLowerCase().includes(lower) && !s.toLowerCase().startsWith(lower)
  );
  
  // Merge: startsWith first, then contains
  const merged = [...startsWith, ...contains];
  
  return merged.slice(0, maxResults);
}
