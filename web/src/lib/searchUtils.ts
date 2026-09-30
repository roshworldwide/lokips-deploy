import Fuse from 'fuse.js';
import { AITool } from './index';

// ========== SYNONYM MAPPING ==========
export const SEARCH_SYNONYMS: Record<string, string[]> = {
  // Text & Language
  'text to speech': ['tts', 'voice', 'audio', 'speech synthesis', 'voice generation', 'narration'],
  'speech to text': ['stt', 'transcription', 'voice recognition', 'dictation', 'whisper'],
  'translate': ['translation', 'multilingual', 'language', 'i18n', 'localization'],
  'writing': ['text generation', 'content creation', 'copywriting', 'article', 'blog'],
  'grammar': ['proofreading', 'spell check', 'editing', 'writing assistant'],
  'summarize': ['summary', 'summarization', 'tldr', 'digest', 'condense'],
  'chatbot': ['chat', 'conversational', 'assistant', 'dialogue', 'customer support'],
  
  // Image
  'image': ['picture', 'photo', 'visual', 'graphic', 'illustration'],
  'image generation': ['text to image', 'ai art', 'image creation', 'dall-e', 'midjourney', 'stable diffusion'],
  'image editing': ['photo editing', 'image manipulation', 'retouching', 'enhancement'],
  'remove background': ['background removal', 'cutout', 'transparent', 'bg remove'],
  'upscale': ['enhance', 'super resolution', 'hd', 'improve quality', 'sharpen'],
  'ocr': ['text recognition', 'extract text', 'read image', 'document scan', 'text from image'],
  'face': ['facial recognition', 'face detection', 'face swap', 'deepfake', 'portrait'],
  
  // Video
  'video': ['clip', 'footage', 'film', 'movie', 'animation'],
  'video editing': ['video creation', 'video maker', 'video generation'],
  'subtitle': ['captions', 'srt', 'closed captions', 'transcribe video'],
  
  // Audio
  'audio': ['sound', 'music', 'voice', 'podcast', 'recording'],
  'music': ['song', 'melody', 'beat', 'composition', 'soundtrack', 'music generation'],
  'voice clone': ['voice cloning', 'voice synthesis', 'custom voice', 'voice replication'],
  'noise removal': ['denoise', 'noise reduction', 'clean audio', 'noise cancellation'],
  
  // Code & Dev
  'code': ['coding', 'programming', 'developer', 'software', 'script'],
  'code generation': ['copilot', 'code assistant', 'autocomplete', 'code completion'],
  'debug': ['debugging', 'fix code', 'error', 'bug fix', 'troubleshoot'],
  'api': ['endpoint', 'rest', 'graphql', 'integration', 'webhook'],
  'database': ['db', 'sql', 'nosql', 'data storage', 'mongodb', 'postgres'],
  'website': ['web app', 'frontend', 'landing page', 'web builder', 'site builder'],
  
  // AI & ML
  'nlp': ['natural language', 'text analysis', 'sentiment', 'language model', 'text processing'],
  'llm': ['large language model', 'gpt', 'claude', 'gemini', 'language ai'],
  'computer vision': ['cv', 'image recognition', 'object detection', 'visual ai'],
  'machine learning': ['ml', 'model training', 'deep learning', 'neural network', 'ai model'],
  'fine tune': ['fine-tuning', 'model training', 'custom model', 'transfer learning'],
  'embedding': ['vector', 'semantic search', 'similarity', 'vector database'],
  'rag': ['retrieval', 'knowledge base', 'document qa', 'retrieval augmented'],
  
  // Data
  'data analysis': ['analytics', 'data science', 'visualization', 'insights', 'dashboard'],
  'scraping': ['web scraping', 'crawler', 'data extraction', 'parsing', 'scraper'],
  'pdf': ['document', 'pdf reader', 'pdf editor', 'document processing'],
  'spreadsheet': ['excel', 'csv', 'table', 'data table', 'sheets'],
  
  // Business
  'marketing': ['seo', 'ads', 'advertising', 'social media', 'campaign', 'growth'],
  'email': ['email marketing', 'newsletter', 'cold email', 'outreach', 'email writer'],
  'presentation': ['slides', 'pitch deck', 'powerpoint', 'keynote'],
  'design': ['ui', 'ux', 'graphic design', 'logo', 'branding', 'figma'],
  'automation': ['workflow', 'automate', 'no-code', 'zapier', 'integration'],
  
  // Security
  'security': ['cybersecurity', 'encryption', 'privacy', 'vulnerability', 'penetration testing'],
  
  // 3D & Gaming
  '3d': ['three-d', '3d model', '3d generation', 'mesh', 'cad'],
  'game': ['gaming', 'game development', 'unity', 'unreal', 'game engine'],
  
  // Specific use cases
  'make money': ['monetization', 'revenue', 'business', 'saas', 'startup'],
  'homework': ['education', 'study', 'learning', 'tutor', 'academic'],
  'resume': ['cv', 'job application', 'career', 'hiring'],
  'logo': ['brand', 'branding', 'logo maker', 'logo design', 'identity'],
};

// ========== EXPAND QUERY WITH SYNONYMS ==========
export function expandQuery(query: string): string {
  const lower = query.toLowerCase().trim();
  const expanded = new Set(lower.split(/\s+/));
  
  // Check each synonym group
  for (const [key, synonyms] of Object.entries(SEARCH_SYNONYMS)) {
    const allTerms = [key, ...synonyms];
    const queryWords = lower;
    
    if (allTerms.some(term => queryWords.includes(term.toLowerCase()))) {
      allTerms.forEach(term => {
        term.split(/\s+/).forEach(word => expanded.add(word.toLowerCase()));
      });
    }
  }
  
  return Array.from(expanded).join(' ');
}

// ========== GENERATE SEARCH TERMS FOR TOOL ==========
function generateSearchTerms(tool: AITool): string {
  const terms: string[] = [];
  
  // Add category-related synonyms
  const category = (tool.category || '').toLowerCase();
  for (const [key, synonyms] of Object.entries(SEARCH_SYNONYMS)) {
    if (category.includes(key) || synonyms.some(s => category.includes(s))) {
      terms.push(key, ...synonyms);
    }
  }
  
  // Add tag-related synonyms
  const tags = Array.isArray(tool.tags) ? tool.tags : [];
  tags.forEach(tag => {
    const tagLower = tag.toLowerCase();
    for (const [key, synonyms] of Object.entries(SEARCH_SYNONYMS)) {
      if (tagLower.includes(key) || synonyms.some(s => tagLower.includes(s))) {
        terms.push(key, ...synonyms);
      }
    }
  });
  
  return terms.join(' ');
}

// ========== CREATE FUSE.JS SEARCH INDEX ==========
export function createSearchIndex(tools: AITool[]): Fuse<AITool & { searchTerms: string }> {
  const fuseOptions: any = {
    keys: [
      { name: 'name', weight: 3 },
      { name: 'tagline', weight: 2.5 },
      { name: 'description', weight: 2 },
      { name: 'category', weight: 2.5 },
      { name: 'tags', weight: 2 },
      { name: 'technicalSpecs', weight: 1 },
      { name: 'searchTerms', weight: 2 },
    ],
    threshold: 0.4,
    distance: 200,
    minMatchCharLength: 2,
    includeScore: true,
    shouldSort: true,
    findAllMatches: true,
    ignoreLocation: true,
  };
  
  // Add expanded search terms to each tool
  const enrichedTools = tools.map(tool => ({
    ...tool,
    searchTerms: generateSearchTerms(tool),
  }));
  
  return new Fuse(enrichedTools, fuseOptions);
}

// ========== SEARCH FUNCTION ==========
export function searchTools(
  query: string,
  fuseIndex: Fuse<AITool & { searchTerms: string }>,
  allTools: AITool[]
): AITool[] {
  if (!query || query.trim().length === 0) {
    return allTools;
  }
  
  // Expand query with synonyms
  const expandedQuery = expandQuery(query);
  
  console.log('🔍 Search query:', query);
  console.log('🔍 Expanded query:', expandedQuery);
  
  // Search with expanded query
  const results = fuseIndex.search(expandedQuery);
  
  // Also search with original query and merge
  const originalResults = fuseIndex.search(query);
  
  // Merge and deduplicate, keeping best score
  const scoreMap = new Map<string, any>();
  
  [...results, ...originalResults].forEach(result => {
    const existing = scoreMap.get(result.item.id);
    if (!existing || (result.score !== undefined && existing.score !== undefined && result.score < existing.score)) {
      scoreMap.set(result.item.id, result);
    }
  });
  
  // Convert back to sorted array
  const merged = Array.from(scoreMap.values())
    .sort((a, b) => (a.score || 0) - (b.score || 0))
    .map(r => r.item);
  
  console.log('🔍 Results found:', merged.length);
  
  return merged;
}

// ========== PHASE 2: Claude API Integration (Placeholder) ==========
// Uncomment when backend is connected (2-3 days)
//
// export async function aiSearch(query: string, tools: AITool[]): Promise<AITool[]> {
//   const response = await fetch('/api/search', {
//     method: 'POST',
//     headers: { 'Content-Type': 'application/json' },
//     body: JSON.stringify({ 
//       query,
//       tools: tools.map(t => ({ 
//         id: t.id, 
//         name: t.name, 
//         category: t.category, 
//         description: t.description 
//       }))
//     })
//   });
//   const data = await response.json();
//   return data.results; // Claude-ranked results with explanations
// }