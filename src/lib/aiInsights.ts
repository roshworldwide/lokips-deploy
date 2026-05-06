import { AIInsight } from '@/components/AIInsightCard';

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
