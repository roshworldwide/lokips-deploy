import { readFileSync } from 'node:fs';
import { TOOL_CATEGORIES_FLAT } from '../../src/lib/toolCategories.js';

const argv = process.argv.slice(2);
const inputPath = argv.find((a) => !a.startsWith('--'));
const REPORT = argv.includes('--report');

if (!inputPath) {
  console.error('usage: tsx scripts/parse-tools.ts <tools_raw.txt> [--report]');
  process.exit(1);
}

const CATEGORY_OVERRIDES: Record<string, string> = {
  'ai productivity tools': 'Task Management',
  'ai writing & content generation': 'Copywriting',
  'ai chatbots & assistants': 'Customer Support (Chatbots)',
  'ai coding & development': 'Code Assistant',
  'ai automation & agents': 'Automation Workflows',
  'ai business tools': 'Startup Tools',
  'ai marketing tools': 'Social Media Management',
  'ai design & creative tools': 'Design Assistant (UI/UX)',
  'ai audio & music generation': 'Music Generation',
  'ai art generators': 'Art Generation',
  'ai seo tools': 'SEO Optimization',
  'ai social media tools': 'Social Media Management',
  'ai customer support': 'Customer Support (Chatbots)',
  'ai sales & crm tools': 'Sales Outreach',
  'ai analytics & data tools': 'Data Analysis',
  'ai research & search tools': 'Research Assistant',
  'ai no-code builders': 'App Builders (No-Code/Low-Code)',
  'ai translation tools': 'Translation',
  'ai meeting assistants': 'Meeting Summaries',
  'ai presentation tools': 'Presentations & Pitch Decks',
  'ai photo editing': 'Image Editing',
  'ai 3d generation': '3D Modeling',
  'ai gaming tools': 'Gaming',
  'ai finance & accounting': 'Finance & Accounting',
  'ai hr & recruitment': 'Human Resources & Recruiting',
  'ai legal tools': 'Legal Document Analysis',
  'ai education & learning': 'Tutoring',
  'ai healthcare tools': 'Mental Health & Therapy',
  'ai e-commerce tools': 'E-commerce Optimization',
  'ai workflow automation': 'Automation Workflows',
  'ai personalization tools': 'Automation Workflows',
  'ai security & privacy': 'Cybersecurity',
  'ai agents & multi-agent systems': 'Automation Workflows',
  'ai story teller': 'Storyteller',
  'ai spreadsheet formulas': 'Spreadsheet Formulas (Excel/Sheets)',
  'ai developer tools': 'Developer Tools',
  'ai text to speech': 'Text-To-Speech (TTS)',
  'ai voice generation': 'Text-To-Speech (TTS)',
};

const LEAF_BY_LOWER = new Map(TOOL_CATEGORIES_FLAT.map((c) => [c.toLowerCase(), c]));

const UNTITLED_BLOCK_CATEGORIES: Record<number, string> = {
  4931: 'Text-To-Speech (TTS)',
};

const DUPLICATE_BLOCKS = new Set<number>([4430, 12695]);

const UMBRELLA_HEADERS = [
  'ai productivity tools',
  'ai writing & content generation',
  'ai chatbots & assistants',
  'ai coding & development',
  'ai business tools',
  'ai marketing tools',
  'ai design & creative tools',
  'ai automation & agents',
];

const UMBRELLA_BLOCK_LINES = new Set<number>([4931]);

function isUmbrella(header: string | null): boolean {
  if (!header) return false;
  const s = header
    .replace(/^[\s#.]*/, '')
    .replace(/^\d{1,3}\s*[).]\s*/, '')
    .replace(/\s*:\s*$/, '')
    .replace(/^first category done\s*-\s*/i, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return UMBRELLA_HEADERS.includes(s);
}

function normalizeCategory(raw: string): string | null {
  let s = raw
    .replace(/^[\s#.]*/, '')
    .replace(/^\d{1,3}\s*[).]\s*/, '')
    .replace(/\s*:\s*$/, '')
    .replace(/^first category done\s*-\s*/i, '')
    .trim();
  const lower = s.toLowerCase().replace(/\s+/g, ' ');

  if (CATEGORY_OVERRIDES[lower]) return CATEGORY_OVERRIDES[lower];
  if (LEAF_BY_LOWER.has(lower)) return LEAF_BY_LOWER.get(lower)!;

  const noAi = lower.replace(/^ai\s+/, '');
  if (CATEGORY_OVERRIDES[noAi]) return CATEGORY_OVERRIDES[noAi];
  if (LEAF_BY_LOWER.has(noAi)) return LEAF_BY_LOWER.get(noAi)!;

  const noTools = noAi.replace(/\s+tools?$/, '');
  if (LEAF_BY_LOWER.has(noTools)) return LEAF_BY_LOWER.get(noTools)!;

  return null;
}

function isProse(line: string): boolean {
  const s = line.trim();
  if (!s || s.length > 75) return false;
  if (s.includes('"')) return false;
  if (/^[[\]{},]+$/.test(s)) return false;
  if (/^please import/i.test(s)) return false;
  return /[A-Za-z]/.test(s);
}

function unwrap(text: string): string {
  const out: string[] = [];
  let inString = false;
  let escaped = false;
  let valueStart = -1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (escaped) {
      out.push(ch);
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      out.push(ch);
      escaped = true;
      continue;
    }
    if (ch === '"') {
      out.push(ch);
      inString = !inString;
      valueStart = inString ? out.length : -1;
      continue;
    }

    if (ch === '\r') continue;

    if (ch === '\n' || ch === '\f' || ch === '\v') {
      if (!inString) {
        out.push(' ');
        continue;
      }
      let j = i + 1;
      while (j < text.length && /[ \t\r\n\f\v]/.test(text[j]!)) j++;

      const soFar = out.slice(valueStart).join('');
      const tail = soFar.split(/\s/).pop() ?? '';
      const midUrl = /^https?:\/\//.test(tail) || (/^[\w./%~#?=&+-]+$/.test(tail) && /https?:\/\/\S*$/.test(soFar));

      if (soFar.endsWith(' ')) {
      } else if (midUrl) {
      } else {
        out.push(' ');
      }
      i = j - 1;
      continue;
    }

    out.push(ch);
  }
  return out.join('');
}

interface RawTool {
  name?: string;
  tagline?: string;
  description?: string;
  website_url?: string;
  tool_banner_url?: string;
  contact_email?: string;
  pricing?: string;
  keywords?: string[];
}

interface Block {
  header: string | null;
  category: string | null;
  headerLine: number;
  umbrella: boolean;
  tools: RawTool[];
  parseError?: string;
}

const lines = readFileSync(inputPath, 'utf-8').split('\n');

const OPENS = (s: string) => /^\s*(?:copy the json below\s*:\s*)?\[\s*$/i.test(s);
const CLOSES = (s: string) => /^\s*\]\s*,?\s*$/.test(s);

const blocks: Block[] = [];

let skippedDuplicateBlocks = 0;

for (let i = 0; i < lines.length; i++) {
  if (!OPENS(lines[i]!)) continue;

  let header: string | null = null;
  let headerLine = i + 1;
  for (let k = i - 1; k >= 0 && k >= i - 6; k--) {
    const s = lines[k]!.trim();
    if (!s) continue;
    if (CLOSES(s) || s === '}' || s.startsWith('"')) break;
    if (s === '#') continue;
    if (/^please import/i.test(s)) continue;
    if (!isProse(lines[k]!)) break;
    header = s;
    headerLine = k + 1;
    break;
  }

  const body: string[] = [lines[i]!.replace(/^.*?\[/, '[')];
  let end = i;
  for (let j = i + 1; j < lines.length; j++) {
    body.push(lines[j]!);
    if (CLOSES(lines[j]!)) { end = j; break; }
    end = j;
  }

  if (DUPLICATE_BLOCKS.has(i + 1)) {
    skippedDuplicateBlocks++;
    i = end;
    continue;
  }

  const block: Block = {
    header,
    category: header ? normalizeCategory(header) : (UNTITLED_BLOCK_CATEGORIES[i + 1] ?? null),
    headerLine,
    umbrella: isUmbrella(header) || UMBRELLA_BLOCK_LINES.has(i + 1),
    tools: [],
  };
  try {
    const arr = JSON.parse(unwrap(body.join('\n')));
    if (Array.isArray(arr)) block.tools = arr;
  } catch (e) {
    block.parseError = e instanceof Error ? e.message : String(e);
  }
  blocks.push(block);
  i = end;
}

const clip = (s: string | undefined, n: number) => (s ?? '').trim().slice(0, n);
const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

interface OutRow {
  name: string;
  tagline: string;
  description: string;
  category?: string;
  imageUrl: string | null;
  websiteUrl: string | null;
  priceInr: number;
  tags: string[];
}

const unmapped = new Map<string, number>();
const noCategory: string[] = [];
const failures: string[] = [];
let parsedCount = 0;
let missingUrl = 0;

const merged = new Map<string, OutRow>();
const extraCategories = new Map<string, Set<string>>();
const dupCounts = new Map<string, number>();
const categoryIsUmbrella = new Map<string, boolean>();

for (const b of blocks) {
  if (b.parseError) failures.push(`line ${b.headerLine} (${b.header ?? 'untitled'}): ${b.parseError.slice(0, 160)}`);
  if (b.header && !b.category) unmapped.set(b.header, b.tools.length);
  if (!b.header && !b.category) noCategory.push(`line ${b.headerLine}: untitled block, ${b.tools.length} tools`);

  for (const t of b.tools) {
    if (!t.name?.trim()) continue;
    parsedCount++;

    const url = (t.website_url ?? '').trim();
    const banner = (t.tool_banner_url ?? '').trim();
    if (!/^https?:\/\//i.test(url)) missingUrl++;

    const row: OutRow = {
      name: clip(t.name, 120),
      tagline: clip(t.tagline, 200),
      description: clip(
        [
          t.description ?? '',
          t.pricing ? `\n\nPricing: ${t.pricing}` : '',
          t.contact_email && !/^not available$/i.test(t.contact_email.trim()) ? `\nContact: ${t.contact_email}` : '',
        ]
          .join('')
          .trim(),
        8000,
      ),
      category: b.category ?? undefined,
      imageUrl: /^https?:\/\//i.test(banner) ? banner : null,
      websiteUrl: /^https?:\/\//i.test(url) ? url : null,
      priceInr: 0,
      tags: (t.keywords ?? []).map((k) => String(k).trim().slice(0, 40)).filter(Boolean),
    };

    const key = slugify(row.name);
    if (!key) continue;

    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, row);
      extraCategories.set(key, new Set());
      dupCounts.set(key, 1);
      categoryIsUmbrella.set(key, b.umbrella);
      continue;
    }

    dupCounts.set(key, (dupCounts.get(key) ?? 1) + 1);

    if (row.category && categoryIsUmbrella.get(key) && !b.umbrella) {
      if (prev.category) extraCategories.get(key)!.add(prev.category);
      prev.category = row.category;
      categoryIsUmbrella.set(key, false);
    } else if (row.category && row.category !== prev.category) {
      extraCategories.get(key)!.add(row.category);
    }
    if (row.description.length > prev.description.length) prev.description = row.description;
    if (row.tagline.length > prev.tagline.length) prev.tagline = row.tagline;
    if (!prev.websiteUrl && row.websiteUrl) prev.websiteUrl = row.websiteUrl;
    if (!prev.imageUrl && row.imageUrl) prev.imageUrl = row.imageUrl;
    prev.tags.push(...row.tags);
  }
}

let emitted = 0;
for (const [key, row] of merged) {
  const tags: string[] = [];
  const seen = new Set<string>();
  const extras = [...extraCategories.get(key)!].filter((c) => c !== row.category);
  for (const t of [...extras, ...row.tags]) {
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    tags.push(t);
    if (tags.length === 20) break;
  }
  row.tags = tags;
  if (!REPORT) process.stdout.write(JSON.stringify(row) + '\n');
  emitted++;
}

const log = (s: string) => process.stderr.write(s + '\n');
const repeated = [...dupCounts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);

log('');
log(`Blocks:              ${blocks.length} (skipped ${skippedDuplicateBlocks} copy-paste duplicates)`);
log(`Tool entries parsed: ${parsedCount}`);
log(`Unique tools out:    ${emitted}`);
log(`Merged duplicates:   ${parsedCount - emitted} (across ${repeated.length} tools listed in >1 category)`);
log(`Categories mapped:   ${blocks.filter((b) => b.category).length}/${blocks.length} blocks`);
log(`Distinct categories: ${new Set([...merged.values()].map((r) => r.category).filter(Boolean)).size}`);
log(`Rows with no category: ${[...merged.values()].filter((r) => !r.category).length}`);
log(`Rows missing website:  ${[...merged.values()].filter((r) => !r.websiteUrl).length}`);

if (failures.length) {
  log(`\nJSON parse failures (${failures.length}):`);
  for (const f of failures.slice(0, 20)) log(`  ${f}`);
}
if (unmapped.size) {
  log(`\nHeaders with no taxonomy match (${unmapped.size}) — these import with no category:`);
  for (const [h, n] of unmapped) log(`  ${String(n).padStart(4)} tools  ${h}`);
}
if (noCategory.length) {
  log(`\nUntitled blocks (${noCategory.length}):`);
  for (const s of noCategory) log(`  ${s}`);
}
if (repeated.length) {
  log(`\nMost-repeated tools (kept once; category = first listing, rest folded into tags):`);
  for (const [k, n] of repeated.slice(0, 15)) {
    const chosen = merged.get(k)?.category ?? '(none)';
    const others = [...extraCategories.get(k)!].filter((c) => c !== merged.get(k)?.category);
    log(`  ${n}x  ${k.padEnd(24)} -> ${chosen}${others.length ? `   [also: ${others.join(', ')}]` : ''}`);
  }
}
