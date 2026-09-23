/**
 * Query understanding for the tools search — the "Google-ish" layer.
 *
 * Two capabilities, both deterministic (no ML model, nothing to cold-start on a
 * small Fly machine):
 *
 *  1. INTENT/SYNONYM EXPANSION — users describe what they want in everyday words
 *     ("make pictures", "fix my grammar", "cv"); the catalogue speaks its own
 *     vocabulary ("image generation", "grammar checker", "resume"). The map
 *     below translates common intent words into catalogue vocabulary, and the
 *     expanded token set feeds the recall pass + tag matching.
 *
 *  2. QUALIFIER STOPWORDS — "best free ai tool for ..." qualifiers carry no
 *     signal ("best", "free", "tool", "app", "ai", ...) and would dilute
 *     tag/coverage matching, so they are stripped from the EXPANSION set only.
 *     The raw query is untouched — name matching still sees every word.
 *
 * Spell correction lives in tools.routes.ts (it needs the DB): unknown tokens
 * are trigram-corrected against the catalogue's own tag/category vocabulary.
 */

/** Words that qualify a query without describing the tool. */
export const QUALIFIER_STOPWORDS = new Set([
  'a', 'an', 'the', 'i', 'me', 'my', 'to', 'for', 'of', 'in', 'on', 'with', 'and', 'or',
  'best', 'top', 'good', 'great', 'cheap', 'free', 'paid', 'new', 'latest',
  'tool', 'tools', 'app', 'apps', 'software', 'platform', 'website', 'site', 'online',
  'ai', 'want', 'need', 'help', 'please', 'something', 'anything', 'some', 'any',
  'looking', 'find', 'get', 'give', 'show', 'that', 'which', 'can', 'will', 'is', 'are',
  'way', 'ways', 'how', 'what',
  // Generic action verbs: the OBJECT carries the intent, never the verb.
  // "fix my grammar" is about grammar (not debugging tools that own "fix");
  // "make pictures" is about images (not Make/Integromat). Dropped from the
  // EXPANSION set only — the raw query still drives the precise pass, so a
  // literal search for "make" alone still finds Make.
  'make', 'makes', 'making', 'made', 'create', 'creates', 'creating',
  'turn', 'turns', 'turning', 'convert', 'converts', 'converting',
  'fix', 'fixes', 'fixing', 'improve', 'improves', 'improving',
  'look', 'looks', 'better', 'use', 'using', 'do', 'does', 'doing', 'helps',
]);

/**
 * intent word → catalogue vocabulary. Keys are single lowercase tokens (the
 * tokenizer splits on non-alphanumerics, so "text-to-speech" arrives as
 * ["text","to","speech"]). Values are appended to the expansion set.
 */
export const SYNONYMS: Record<string, string[]> = {
  // images & art
  picture: ['image'], pictures: ['image'], photo: ['image', 'photo'], photos: ['image', 'photo'],
  pic: ['image'], pics: ['image'], img: ['image'], wallpaper: ['image', 'art'],
  draw: ['art', 'image'], drawing: ['art', 'image'], paint: ['art'], sketch: ['art', 'image'],
  cartoon: ['art', 'anime'], anime: ['anime', 'art'], illustration: ['art', 'image'],
  // video
  movie: ['video'], movies: ['video'], film: ['video'], clip: ['video'], clips: ['video'],
  reel: ['video'], reels: ['video'], youtube: ['video'], shorts: ['video'],
  animation: ['animation', 'video'], animate: ['animation'],
  // audio & voice
  song: ['music'], songs: ['music'], tune: ['music'], beat: ['music'], track: ['music'],
  audio: ['audio'], sound: ['audio'], voice: ['voice', 'speech', 'audio'],
  speak: ['speech', 'voice'], speech: ['speech', 'voice'], tts: ['speech', 'voice'],
  narration: ['voice', 'speech'], voiceover: ['voice', 'speech'], sing: ['music'],
  podcast: ['podcast', 'audio'], dub: ['dubbing', 'voice'], dubbing: ['dubbing', 'voice'],
  // transcription & meetings
  transcribe: ['transcription'], transcript: ['transcription'], transcription: ['transcription'],
  meeting: ['meeting', 'transcription'], meetings: ['meeting', 'transcription'],
  subtitles: ['subtitles', 'captions'], captions: ['captions', 'subtitles'], caption: ['captions'],
  // writing
  write: ['writing'], writing: ['writing'], writer: ['writing'], written: ['writing'],
  blog: ['blog', 'writing'], article: ['blog', 'writing'], articles: ['blog', 'writing'],
  copy: ['copywriting'], copywriting: ['copywriting'],
  story: ['storytelling', 'writing'], stories: ['storytelling'], novel: ['storytelling', 'writing'],
  script: ['script', 'writing'], screenplay: ['script'],
  grammar: ['grammar'], spelling: ['grammar'], proofread: ['grammar'], proofreading: ['grammar'],
  mistake: ['grammar'], mistakes: ['grammar'], error: ['grammar'], errors: ['grammar'],
  essay: ['writing', 'grammar'], homework: ['education'],
  paraphrase: ['paraphrasing'], rephrase: ['paraphrasing'], reword: ['paraphrasing'], rewrite: ['paraphrasing'],
  summarize: ['summarizer'], summarise: ['summarizer'], summary: ['summarizer'], tldr: ['summarizer'],
  email: ['email'], emails: ['email'], newsletter: ['email', 'marketing'],
  // career
  resume: ['resume', 'career'], cv: ['resume', 'career'], cover: ['cover'],
  job: ['job', 'career', 'recruiting'], jobs: ['job', 'career'], interview: ['career', 'interview'],
  hiring: ['recruiting', 'hr'], recruit: ['recruiting', 'hr'], recruiting: ['recruiting', 'hr'], hr: ['hr', 'recruiting'],
  // business
  sell: ['ecommerce', 'sales'], selling: ['ecommerce', 'sales'], shop: ['ecommerce'], store: ['ecommerce'],
  ecommerce: ['ecommerce'], shopify: ['ecommerce'], dropshipping: ['ecommerce'],
  sales: ['sales', 'crm'], crm: ['crm', 'sales'], leads: ['sales', 'outreach'], outreach: ['outreach', 'sales'],
  marketing: ['marketing'], ads: ['advertising', 'marketing'], ad: ['advertising'], advertising: ['advertising'],
  seo: ['seo'], keywords: ['seo'], ranking: ['seo'],
  startup: ['startup'], startups: ['startup'], founder: ['startup'], business: ['business', 'startup'],
  pitch: ['pitch', 'presentations'], deck: ['presentations', 'pitch'], decks: ['presentations'],
  presentation: ['presentations', 'slides'], presentations: ['presentations', 'slides'],
  slides: ['slides', 'presentations'], slide: ['slides'], powerpoint: ['presentations', 'slides'], ppt: ['presentations'],
  invoice: ['finance', 'accounting'], invoices: ['finance', 'accounting'],
  accounting: ['accounting', 'finance'], bookkeeping: ['accounting', 'finance'],
  finance: ['finance'], money: ['finance'], budget: ['finance', 'personal finance'], budgeting: ['personal finance'],
  tax: ['finance', 'accounting'], taxes: ['finance', 'accounting'],
  invest: ['investing', 'finance'], investing: ['investing', 'finance'], stocks: ['investing', 'finance'],
  crypto: ['finance'], trading: ['investing', 'finance'],
  legal: ['legal'], law: ['legal'], contract: ['legal', 'contract'], contracts: ['legal', 'contract'], lawyer: ['legal'],
  // support & chat
  chatbot: ['chatbot', 'customer support'], bot: ['chatbot'], chat: ['chatbot', 'chat'],
  support: ['customer support', 'support'], customer: ['customer support'], helpdesk: ['customer support'],
  assistant: ['assistant', 'chatbot'],
  // social
  social: ['social media'], instagram: ['social media'], twitter: ['social media'], facebook: ['social media'],
  linkedin: ['social media'], tiktok: ['social media'], hashtags: ['social media'],
  // productivity
  schedule: ['scheduling', 'calendar'], scheduling: ['scheduling', 'calendar'], calendar: ['calendar', 'scheduling'],
  plan: ['planning', 'task'], planner: ['planning', 'task'], planning: ['planning'],
  task: ['task'], tasks: ['task'], todo: ['task'], productivity: ['productivity', 'task'],
  focus: ['time', 'productivity'], time: ['time'], notes: ['notes'], note: ['notes'], notetaking: ['notes'],
  wiki: ['knowledge'], knowledge: ['knowledge'], brainstorm: ['mind mapping', 'brainstorm'],
  mindmap: ['mind mapping'], workflow: ['automation', 'workflow'], workflows: ['automation', 'workflow'],
  automation: ['automation'], automate: ['automation'], integrate: ['automation', 'api'],
  // documents & data
  pdf: ['pdf', 'document'], document: ['document'], documents: ['document'], docs: ['document'], ocr: ['document'],
  spreadsheet: ['spreadsheet', 'excel'], excel: ['spreadsheet', 'excel'], sheets: ['spreadsheet'],
  data: ['data', 'analytics'], analytics: ['analytics', 'data'], dashboard: ['analytics', 'data'],
  charts: ['analytics', 'data'], research: ['research'], search: ['research', 'search'],
  // dev
  code: ['code', 'developer'], coding: ['code', 'developer'], program: ['code'], programming: ['code', 'developer'],
  developer: ['developer', 'code'], dev: ['developer', 'code'], debug: ['debugging'], bug: ['debugging'], bugs: ['debugging'],
  sql: ['sql', 'database'], database: ['database', 'sql'], query: ['sql'], regex: ['regex'],
  api: ['api'], apis: ['api'], deploy: ['devops'], deployment: ['devops'], devops: ['devops'], cloud: ['devops'],
  test: ['testing'], testing: ['testing'], qa: ['testing'],
  security: ['cybersecurity', 'security'], cybersecurity: ['cybersecurity'], cyber: ['cybersecurity'],
  nocode: ['no-code', 'app builder'], lowcode: ['no-code'],
  build: ['builder'], builder: ['builder'], mvp: ['startup', 'no-code'],
  // design
  design: ['design'], designer: ['design'], ui: ['design', 'ui'], ux: ['design', 'ux'], figma: ['design'],
  logo: ['logo', 'branding'], brand: ['branding'], branding: ['branding'],
  vector: ['vector'], svg: ['vector'], icon: ['design', 'logo'],
  interior: ['interior design'], room: ['interior design'], architecture: ['architecture'], floorplan: ['architecture'],
  model: ['3d', 'modeling'], models: ['3d', 'modeling'], modeling: ['3d modeling'],
  avatar: ['avatar'], avatars: ['avatar'], headshot: ['avatar', 'portrait'], headshots: ['avatar', 'portrait'],
  upscale: ['upscaling'], enhance: ['enhancement', 'upscaling'], restore: ['enhancement'],
  background: ['background'], watermark: ['image editing'],
  // education & life
  learn: ['learning', 'education'], learning: ['learning', 'education'], study: ['education', 'exam'],
  course: ['course', 'education'], courses: ['course'], tutor: ['tutoring'], tutoring: ['tutoring'],
  exam: ['exam'], quiz: ['flashcard', 'exam'], flashcard: ['flashcard'], flashcards: ['flashcard'],
  math: ['math'], maths: ['math'], algebra: ['math'], calculus: ['math'],
  language: ['language', 'translation'], languages: ['language'], translate: ['translation'],
  translation: ['translation'], translator: ['translation'],
  science: ['science', 'research'], history: ['history'],
  fitness: ['fitness'], workout: ['fitness'], gym: ['fitness'], diet: ['fitness'],
  travel: ['travel'], trip: ['travel'], itinerary: ['travel'], vacation: ['travel'],
  recipe: ['recipe'], recipes: ['recipe'], cooking: ['recipe'], meal: ['recipe'],
  game: ['gaming'], games: ['gaming'], gaming: ['gaming'],
  therapy: ['mental health', 'therapy'], anxiety: ['mental health'], stress: ['mental health'],
  meditation: ['mental health'], mental: ['mental health'],
  dating: ['dating'], relationship: ['dating', 'relationships'], gift: ['gift'], gifts: ['gift'],
  astrology: ['astrology'], horoscope: ['astrology'], tarot: ['astrology'],
  property: ['real estate'], realestate: ['real estate'], estate: ['real estate'], house: ['real estate'],
};

/**
 * Expand raw query tokens into catalogue vocabulary.
 * Returns the original content tokens (qualifiers stripped) plus every synonym
 * expansion, deduped and capped so a long query stays cheap.
 */
export function expandTokens(tokens: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (t: string) => {
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  };
  for (const tok of tokens) {
    if (QUALIFIER_STOPWORDS.has(tok)) continue;
    add(tok);
    for (const syn of SYNONYMS[tok] ?? []) for (const word of syn.split(' ')) add(word);
  }
  return out.slice(0, 16);
}
