import { describe, it, expect } from 'vitest';
import { categorize, normalize } from '../src/lib/topicCategories.js';

// No database and no GROK_API_KEY (vitest.config blanks it): phase 1 only. The cases and expected
// output are the admin handoff's own (README "Categorizer — actual output").
describe('hashtag categorizer (phase 1)', () => {
  it('splits CamelCase and digits before lowercasing', () => {
    expect(normalize('#PaperLeak2026')).toBe('paper leak 2026');
    expect(normalize('#GPT6')).toBe('gpt 6');
  });

  it.each([
    ['#PaperLeak2026', ['Students outside CBSE HQ demanding reexam', 'Delhi police lathi-charge 19 detained'], 'Politics', 0.4],
    ['#INDvsAUS', ['Kohli century at the MCG', 'Bumrah 5 wickets in session'], 'Sports', 0.4],
    ['#ZeptoIPO', ['Zepto files DRHP', '₹4600 crore IPO expected'], 'Startups', 0.4],
    ['#Diwali2026', ['Happy Diwali everyone', 'Lakshmi puja tonight'], 'Culture', 0.2],
    ['#GPT6', ['OpenAI releases new model', 'benchmark leaked online'], 'Tech', 0.4],
  ])('%s → %s', async (tag, posts, category, confidence) => {
    expect(await categorize(tag, posts)).toEqual({ category, confidence, source: 'phase1_rules' });
  });

  it('falls back to General when nothing matches and there is no Gemini key', async () => {
    expect(await categorize('#RandomVibes', ['just chilling', 'life is good'])).toEqual({
      category: 'General',
      confidence: 0,
      source: 'phase2_unavailable', // a value topic_categories' CHECK accepts
    });
  });
});
