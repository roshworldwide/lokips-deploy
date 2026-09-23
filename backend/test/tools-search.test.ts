import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, signup } from './helpers.js';

const BASE = '/api/v1';

/**
 * Relevance-ranked tools search: exact-name-first, typo tolerance (pg_trgm),
 * tag matches, multi-word recall fallback, and category-filter composition.
 */
describe('tools: relevance search', () => {
  let app: FastifyInstance;
  let auth: Record<string, string>;

  async function publish(tool: {
    name: string;
    tagline?: string;
    description?: string;
    category?: string;
    tags?: string[];
  }) {
    const r = await app.inject({
      method: 'POST',
      url: `${BASE}/tools`,
      headers: auth,
      payload: {
        name: tool.name,
        tagline: tool.tagline ?? '',
        description: tool.description ?? '',
        category: tool.category,
        tags: tool.tags ?? [],
        isPublished: true,
      },
    });
    expect(r.statusCode).toBe(201);
  }

  beforeAll(async () => {
    app = await makeApp();
    ({ auth } = await signup(app));

    await publish({
      name: 'PixelForge',
      tagline: 'AI image generation studio',
      description: 'Generate stunning images from text prompts with diffusion models.',
      category: 'Image Generation',
      tags: ['image generation', 'art'],
    });
    await publish({
      name: 'CopyCrafter',
      tagline: 'Marketing copy in seconds',
      description: 'Writes ad copy, emails and landing pages. Mentions image workflows once.',
      category: 'Copywriting',
      tags: ['copywriting', 'marketing'],
    });
    await publish({
      name: 'Grammorly Clone',
      tagline: 'Grammar checking assistant',
      description: 'Fixes grammar and spelling.',
      category: 'Grammar Checker',
      tags: ['grammar'],
    });
    await publish({
      name: 'DeckWizard',
      tagline: 'Presentations for startups',
      description: 'Builds pitch decks and slide presentations automatically.',
      category: 'Presentations & Pitch Decks',
      tags: ['presentations', 'startup tools'],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  async function search(q: string, extra = ''): Promise<string[]> {
    const res = await app.inject({ method: 'GET', url: `${BASE}/tools?q=${encodeURIComponent(q)}${extra}` });
    expect(res.statusCode).toBe(200);
    return (res.json() as { tools: { name: string }[] }).tools.map((t) => t.name);
  }

  it('ranks a name match above a description mention', async () => {
    // Multi-word query: the precise AND pass matches only PixelForge; the
    // recall merge may append CopyCrafter (it mentions "image") but it must
    // NEVER outrank the tool whose tagline/tags genuinely match both words.
    const both = await search('image generation');
    expect(both[0]).toBe('PixelForge');
    const ccAt = both.indexOf('CopyCrafter');
    if (ccAt !== -1) expect(ccAt).toBeGreaterThan(0);

    // Single-word query: both match, but the tagline/tag match outranks the
    // passing description mention.
    const single = await search('image');
    expect(single[0]).toBe('PixelForge');
    expect(single.indexOf('CopyCrafter')).toBeGreaterThan(0);
  });

  it('exact name match wins outright', async () => {
    const names = await search('pixelforge');
    expect(names[0]).toBe('PixelForge');
  });

  it('tolerates typos via trigram similarity', async () => {
    const names = await search('pixelforg');
    expect(names).toContain('PixelForge');
  });

  it('matches tags', async () => {
    const names = await search('startup');
    expect(names).toContain('DeckWizard');
  });

  it('multi-word natural query falls back to OR recall instead of empty', async () => {
    // "presentation" (singular, stemmed) + a word appearing nowhere.
    const names = await search('presentation zebra');
    expect(names).toContain('DeckWizard');
  });

  it('composes with a category filter', async () => {
    const names = await search('generation', `&category=${encodeURIComponent('Image Generation')}`);
    expect(names).toContain('PixelForge');
    expect(names).not.toContain('CopyCrafter');
  });

  it('understands intent synonyms ("pictures" → image tools)', async () => {
    const names = await search('create pictures');
    expect(names).toContain('PixelForge');
  });

  it('spell-corrects against catalogue vocabulary + strips qualifiers', async () => {
    // "grammer" is not a tool name — trigram name-matching alone can't save it;
    // vocabulary correction ("grammer" → tag "grammar") must.
    const names = await search('best free grammer tool');
    expect(names).toContain('Grammorly Clone');
  });

  it('reports the corrected query in searchMeta ("showing results for…")', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/tools?q=${encodeURIComponent('grammer checker')}` });
    const body = res.json() as { searchMeta?: { correctedQuery: string | null } };
    expect(body.searchMeta?.correctedQuery).toContain('grammar');

    // Clean queries report no correction.
    const clean = await app.inject({ method: 'GET', url: `${BASE}/tools?q=pixelforge` });
    expect((clean.json() as { searchMeta?: { correctedQuery: string | null } }).searchMeta?.correctedQuery ?? null).toBeNull();
  });

  it('search response carries no cursor', async () => {
    const res = await app.inject({ method: 'GET', url: `${BASE}/tools?q=image` });
    expect((res.json() as { nextCursor: string | null }).nextCursor).toBeNull();
  });
});
