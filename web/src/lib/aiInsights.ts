import { AIInsight } from '@/components/AIInsightCard';

import type { AITool } from '@/lib/index';

/** Trim a tagline to a compact clause for inline mentions. */
function shortTagline(tagline: string | undefined | null, max = 70): string {
  const t = (tagline ?? '').trim().replace(/[.\s]+$/, '');
  if (!t) return '';
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 40 ? lastSpace : max)}…`;
}

/** Lowercase the first character for mid-sentence mentions — but leave
 * acronyms ("AI writing assistant") alone. */
const lcFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

const priceTag = (t: AITool): string => {
  // Defensive: an absent/malformed price must never render as "₹NaN".
  const p = typeof t.price === 'number' && Number.isFinite(t.price) ? t.price : 0;
  return t.price === 'free' || p === 0 ? 'free' : `₹${p.toLocaleString('en-IN')}`;
};

/**
 * The search "answer" shown above results — written like a helpful expert
 * reply, but built entirely from the REAL result data: which tool fits best
 * and why, how the alternatives differ, what's free, and how to refine.
 *
 * When the backend has the OpenAI answer layer enabled (OPENAI_API_KEY),
 * `searchMeta.answer` from the server supersedes this; this is the
 * always-available fallback that needs no key and no network.
 */
export function buildSearchInsight(query: string, tools: AITool[], correctedQuery?: string | null): AIInsight {
  const q = query.trim();
  const lines: string[] = [];
  if (correctedQuery && correctedQuery.toLowerCase() !== q.toLowerCase()) {
    lines.push(`Showing results for \u201c${correctedQuery}\u201d (corrected from \u201c${q}\u201d).`);
  }

  // \u2500\u2500 Empty state: be genuinely helpful, not a dead end \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  if (tools.length === 0) {
    lines.push(
      `I couldn't find a match for \u201c${q}\u201d in the Lokips catalogue. That usually means the wording is more specific than the listings \u2014 tools here are described by what they do (\u201cimage generation\u201d, \u201cresume builder\u201d, \u201cgrammar checker\u201d) rather than by brand names or long phrases.`,
      `Three things worth trying: search a broader term (\u201cimage\u201d instead of a product name), describe the goal in one or two words (\u201cwrite faster\u201d \u2192 \u201cwriting\u201d), or open the category filter and browse \u2014 the right tool is often filed under a name you haven't tried yet.`,
      `And if it genuinely isn't here, you've found a gap in the catalogue \u2014 publishing your own tool on Lokips takes only a couple of minutes.`,
    );
    return { title: `No matches for \u201c${q}\u201d`, content: lines.join('\n\n') };
  }

  const byLikes = [...tools].sort((a, b) => (b.likesCount ?? 0) - (a.likesCount ?? 0));
  const top = byLikes[0];
  const freeCount = tools.filter((t) => t.price === 'free' || t.price === 0).length;

  // Category clustering for the opener
  const byCat = new Map<string, number>();
  for (const t of tools) {
    const c = (t.customCategory || t.category || '').toString().trim();
    if (c) byCat.set(c, (byCat.get(c) ?? 0) + 1);
  }
  const topCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  // \u2500\u2500 Single result: a direct, complete answer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  if (tools.length === 1) {
    const tag = shortTagline(top.tagline, 120);
    const likes = top.likesCount ?? 0;
    lines.push(
      `${top.name} is the match for \u201c${q}\u201d${tag ? ` \u2014 ${lcFirst(tag)}` : ''}. It's ${priceTag(top)}${
        likes > 0 ? ` and has ${likes} ${likes === 1 ? 'like' : 'likes'} from the community` : ''
      }.`,
      `Only one result usually means the query is quite specific. If this isn't quite it, try a broader term \u2014 e.g. just \u201c${q.split(/\s+/)[0]}\u201d \u2014 or browse the ${(top.customCategory || top.category || 'same').toString()} category for close neighbours.`,
    );
    return { title: `Best match for \u201c${q}\u201d`, content: lines.join('\n\n') };
  }

  // \u2500\u2500 Multiple results: opener \u2192 top pick + why \u2192 compare \u2192 pricing \u2192 refine \u2500\u2500
  const catPhrase =
    topCats.length >= 2
      ? `, mostly across ${topCats.map(([c, n]) => `${c} (${n})`).join(', ')}`
      : topCats.length === 1
        ? ` in ${topCats[0][0]}`
        : '';
  lines.push(`Good news \u2014 ${tools.length} tools on Lokips can help with \u201c${q}\u201d${catPhrase}. Here's how I'd choose between them.`);

  const likes = top.likesCount ?? 0;
  const why =
    likes > 0
      ? `it's the community favourite for this, with ${likes} ${likes === 1 ? 'like' : 'likes'}`
      : `it's the closest match to what you asked for`;
  const topTag = shortTagline(top.tagline, 90);
  lines.push(`Start with ${top.name} \u2014 ${why}${topTag ? `. ${topTag}` : ''}. It's ${priceTag(top)}.`);

  const alts = byLikes.slice(1, 4);
  if (alts.length > 0) {
    const altClauses = alts.map((t) => {
      const tag = shortTagline(t.tagline, 55);
      return `${t.name}${tag ? ` (${lcFirst(tag)})` : ''}`;
    });
    lines.push(
      `Worth comparing before you commit: ${altClauses.join('; ')}. Open two or three side by side \u2014 the taglines and screenshots make the differences obvious in under a minute.`,
    );
  }

  if (freeCount === tools.length) {
    lines.push('Every result here is free to use, so you can try a few without spending anything.');
  } else if (freeCount > 0) {
    lines.push(
      `${freeCount} of the ${tools.length} are free \u2014 starting with a free one is the fastest way to check this category actually solves your problem before paying for a premium option.`,
    );
  }

  const canSuggestFree = !/\bfree\b/i.test(q) && freeCount > 0 && freeCount < tools.length;
  lines.push(
    canSuggestFree
      ? `Not quite what you meant? Try \u201cfree ${q}\u201d to see only free options, or use the category filter${topCats.length > 0 ? ` \u2014 ${topCats[0][0]} is the biggest group in these results` : ''}.`
      : `Not quite what you meant? Add a word about your goal to narrow things down, or use the category filter${topCats.length > 0 ? ` \u2014 ${topCats[0][0]} is the biggest group in these results` : ''}.`,
  );

  return { title: `Best matches for \u201c${q}\u201d`, content: lines.join('\n\n') };
}


export const MOCK_INSIGHTS: Record<string, AIInsight> = {
  // App Development
  'app|mobile app|build app|create app|develop app': {
    title: 'How to Build a Mobile App',
    content: `Building a mobile app in 2026 is easier than ever. Here are the main approaches:

1. **Native Development** — Swift (iOS) or Kotlin (Android). Best performance but requires separate codebases.

2. **Cross-Platform Frameworks** — React Native, Flutter, or Capacitor let you write once and deploy to both iOS and Android.

3. **No-Code/Low-Code** — Tools like FlutterFlow, Adalo, or Glide let you build apps without coding.

4. **AI-Assisted Development** — Use AI coding assistants to generate code, debug, and iterate faster.

For most startups, we recommend starting with React Native or Flutter for cross-platform reach, then going native if performance demands it.

The tools below on Lokips can help you at every stage — from design to development to deployment.`,
    suggestedTools: ['React Native Builder', 'Flutter UI Kit', 'App Design Pro', 'Mobile Analytics'],
    sources: [
      { name: 'React Native Docs', url: 'https://reactnative.dev' },
      { name: 'Flutter.dev', url: 'https://flutter.dev' },
    ],
  },

  // AI / Machine Learning
  'ai|artificial intelligence|machine learning|ml|deep learning': {
    title: 'AI & Machine Learning Tools',
    content: `Artificial Intelligence and Machine Learning are transforming every industry. Here's a quick overview of the landscape:

**For building AI models:**
PyTorch and TensorFlow remain the top frameworks. Hugging Face Transformers makes it easy to use pre-trained models for NLP, vision, and more.

**For using AI without coding:**
Platforms like OpenAI API, Claude API, and Google Gemini let you integrate AI capabilities via simple API calls.

**For fine-tuning:**
Tools like LoRA, QLoRA, and Axolotl help you customize large language models on your own data.

**For deployment:**
Services like Replicate, Modal, and RunPod make it easy to deploy ML models at scale.

Browse the AI tools published on Lokips below — from computer vision to NLP to generative AI.`,
    suggestedTools: ['TensorFlow Toolkit', 'Hugging Face Models', 'AI Vision Pro', 'NLP Analyzer'],
    sources: [
      { name: 'PyTorch', url: 'https://pytorch.org' },
      { name: 'Hugging Face', url: 'https://huggingface.co' },
    ],
  },

  // Text to Speech
  'text to speech|tts|voice|speech synthesis|audio|narration': {
    title: 'Text-to-Speech (TTS) Tools',
    content: `Text-to-Speech technology has advanced dramatically. Modern TTS engines produce near-human quality speech.

**Popular TTS platforms:**
• ElevenLabs — Most natural-sounding voices, supports voice cloning
• OpenAI TTS — High quality, integrated with ChatGPT ecosystem
• Google Cloud TTS — 200+ voices in 40+ languages
• Amazon Polly — AWS-integrated, good for production apps
• Coqui TTS — Open source, self-hostable

**Use cases:**
• Audiobook narration
• Podcast production
• Accessibility features
• Video voiceovers
• Customer support IVR

Check out the TTS tools published on Lokips below for ready-to-use solutions.`,
    suggestedTools: ['VoiceCraft TTS', 'Audio Narrator', 'Speech Synthesizer'],
    sources: [
      { name: 'ElevenLabs', url: 'https://elevenlabs.io' },
      { name: 'Coqui TTS', url: 'https://coqui.ai' },
    ],
  },

  // Image Generation
  'image|image generation|ai art|generate image|dall-e|midjourney|stable diffusion': {
    title: 'AI Image Generation Tools',
    content: `AI image generation lets you create stunning visuals from text descriptions.

**Top platforms:**
• Midjourney — Best for artistic, stylized images
• DALL-E 3 — Integrated with ChatGPT, great for illustrations
• Stable Diffusion — Open source, run locally or in cloud
• Leonardo AI — Specialized in game assets and concept art
• Ideogram — Best for text-in-images

**Tips for better results:**
• Be specific in your prompts
• Include style references ("in the style of...")
• Specify aspect ratio and resolution
• Use negative prompts to exclude unwanted elements

Browse image generation tools on Lokips below.`,
    suggestedTools: ['Visionary Canvas', 'AI Art Studio', 'Image Generator Pro'],
    sources: [
      { name: 'Stable Diffusion', url: 'https://stability.ai' },
      { name: 'Midjourney', url: 'https://midjourney.com' },
    ],
  },

  // Web Development
  'web|website|frontend|react|web development|web dev|html|css': {
    title: 'Web Development Tools & Frameworks',
    content: `Web development in 2026 offers powerful tools for every skill level.

**Frontend Frameworks:**
• React — Most popular, massive ecosystem
• Next.js — React with server-side rendering, API routes
• Vue.js — Simpler learning curve, great for smaller projects
• Svelte — Fastest runtime performance

**CSS Frameworks:**
• Tailwind CSS — Utility-first, most popular
• shadcn/ui — Beautiful pre-built components
• Bootstrap — Classic, quick prototyping

**No-Code Web Builders:**
• Webflow — Professional sites without code
• Framer — Design-to-code websites
• Wix — Easiest for beginners

**Hosting:**
• Vercel — Best for Next.js
• Netlify — Great free tier
• Railway — Full-stack hosting

Find web development tools on Lokips below.`,
    suggestedTools: ['React Component Library', 'Tailwind UI Kit', 'Web Builder Pro'],
    sources: [
      { name: 'React', url: 'https://react.dev' },
      { name: 'Next.js', url: 'https://nextjs.org' },
    ],
  },

  // Blockchain / Web3
  'blockchain|web3|crypto|nft|solidity|ethereum|defi': {
    title: 'Blockchain & Web3 Development',
    content: `Blockchain development continues to evolve with new tools and frameworks.

**Smart Contract Development:**
• Solidity — Primary language for Ethereum
• Rust — Used for Solana programs
• Hardhat / Foundry — Development frameworks

**DApp Frontends:**
• Ethers.js / Web3.js — Blockchain interaction libraries
• wagmi + viem — Modern React hooks for Ethereum
• RainbowKit — Wallet connection UI

**Chains to build on:**
• Ethereum — Largest ecosystem
• Solana — Fastest, lowest fees
• Polygon — Ethereum L2, very cheap
• Base — Coinbase's L2, growing fast

Explore blockchain tools published on Lokips below.`,
    suggestedTools: ['Smart Contract Auditor', 'DeFi Dashboard', 'NFT Toolkit'],
    sources: [
      { name: 'Ethereum.org', url: 'https://ethereum.org' },
      { name: 'Solana Docs', url: 'https://solana.com' },
    ],
  },

  // Code / Coding
  'code|coding|programming|developer|software|github|copilot': {
    title: 'Coding & Developer Tools',
    content: `Modern development tools supercharge your productivity.

**AI Coding Assistants:**
• GitHub Copilot — AI pair programmer in your IDE
• Claude Code — Agentic coding from terminal
• Cursor — AI-first code editor
• Codeium — Free AI autocomplete

**Development Environments:**
• VS Code — Most popular editor
• JetBrains IDEs — Professional tools for specific languages
• Replit — Browser-based coding

**Version Control & CI/CD:**
• GitHub — Code hosting + Actions for CI/CD
• GitLab — Self-hosted option
• Vercel / Netlify — Auto-deploy from Git

Find developer tools on Lokips below.`,
    suggestedTools: ['Code Assistant AI', 'Debug Helper', 'API Builder'],
    sources: [
      { name: 'GitHub', url: 'https://github.com' },
      { name: 'VS Code', url: 'https://code.visualstudio.com' },
    ],
  },

  // Data / Analytics
  'data|analytics|data science|visualization|dashboard|charts': {
    title: 'Data Science & Analytics Tools',
    content: `Data is the foundation of modern business decisions.

**Analysis:**
• Python (Pandas, NumPy) — Most versatile
• R — Statistical computing
• SQL — Database querying

**Visualization:**
• Tableau — Enterprise dashboards
• Power BI — Microsoft ecosystem
• Plotly / D3.js — Custom web visualizations
• Metabase — Open source BI

**Data Engineering:**
• Apache Spark — Big data processing
• dbt — Data transformation
• Airflow — Workflow orchestration

Explore data tools on Lokips below.`,
    suggestedTools: ['Data Visualizer', 'Analytics Dashboard', 'CSV Processor'],
    sources: [
      { name: 'Pandas', url: 'https://pandas.pydata.org' },
    ],
  },

  // Design / UI
  'design|ui|ux|figma|logo|graphic|brand': {
    title: 'Design & UI/UX Tools',
    content: `Great design is essential for successful products.

**UI/UX Design:**
• Figma — Industry standard, collaborative
• Framer — Design with interactions
• Adobe XD — Adobe ecosystem

**AI Design Tools:**
• Midjourney — Concept art & inspiration
• Galileo AI — AI-generated UI designs
• Uizard — Wireframe to design with AI

**Logo & Branding:**
• Canva — Easy graphic design
• Looka — AI logo generator
• Brandmark — Brand identity in minutes

Find design tools on Lokips below.`,
    suggestedTools: ['UI Design Kit', 'Logo Generator', 'Color Palette AI'],
    sources: [
      { name: 'Figma', url: 'https://figma.com' },
    ],
  },

  // Finance / Fintech
  'finance|fintech|stock|trading|payment|banking': {
    title: 'Finance & Fintech Tools',
    content: `Fintech tools help build financial products and analyze markets.

**Payment Processing:**
• Stripe — Global payments
• Razorpay — India-focused payments
• PayPal — Consumer payments

**Market Data:**
• Yahoo Finance API — Free stock data
• Alpha Vantage — Financial data API
• Bloomberg Terminal — Professional trading

**Personal Finance:**
• Plaid — Bank account linking
• Yodlee — Financial data aggregation

Browse fintech tools on Lokips below.`,
    suggestedTools: ['Stock Analyzer', 'Payment Gateway', 'Finance Dashboard'],
    sources: [
      { name: 'Stripe', url: 'https://stripe.com' },
    ],
  },

  // Security
  'security|cybersecurity|hacking|encryption|vulnerability|penetration': {
    title: 'Cybersecurity Tools',
    content: `Security is critical for every application and business.

**Vulnerability Scanning:**
• Nmap — Network scanning
• Burp Suite — Web app security testing
• OWASP ZAP — Open source security scanner

**Encryption:**
• Let's Encrypt — Free SSL certificates
• HashiCorp Vault — Secrets management

**Monitoring:**
• Snyk — Code vulnerability detection
• Dependabot — Dependency security updates

Find security tools on Lokips below.`,
    suggestedTools: ['Security Scanner', 'Encryption Tool', 'Vulnerability Checker'],
    sources: [],
  },
};

export function generateMockInsight(query: string): AIInsight {
  const q = query.toLowerCase().trim();
  
  // Try to match against predefined insights
  for (const [keywords, insight] of Object.entries(MOCK_INSIGHTS)) {
    const keywordList = keywords.split('|');
    if (keywordList.some(k => q.includes(k))) {
      return insight;
    }
  }
  
  // Generic fallback for any unmatched query
  return {
    title: `About "${query}"`,
    content: `Here's what we found about "${query}" on the Lokips platform.

Browse the tools and projects below that match your search. Each tool has been published by verified developers and companies on our platform.

If you can't find what you're looking for, try different keywords or browse by category using the filter button.

Tip: You can also describe what you need in natural language, like "I need a tool to convert text to speech" — our AI search will find the best matches.`,
    suggestedTools: [],
    sources: [],
  };
}
