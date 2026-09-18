import { AITool } from './index';

export function buildSuggestionsList(tools: AITool[]): string[] {
  const suggestions = new Set<string>();
  
  tools.forEach(tool => {
    if (tool.name) suggestions.add(tool.name);
    
    if (tool.category) suggestions.add(tool.category);
    
    if (Array.isArray(tool.tags)) {
      tool.tags.forEach(tag => suggestions.add(tag));
    }
  });
  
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

export function getAutocompleteSuggestions(
  query: string,
  allSuggestions: string[],
  maxResults: number = 8
): string[] {
  if (!query || query.trim().length === 0) return [];
  
  const lower = query.toLowerCase().trim();
  
  const startsWith = allSuggestions.filter(s =>
    s.toLowerCase().startsWith(lower)
  );
  
  const contains = allSuggestions.filter(s =>
    s.toLowerCase().includes(lower) && !s.toLowerCase().startsWith(lower)
  );
  
  const merged = [...startsWith, ...contains];
  
  return merged.slice(0, maxResults);
}
