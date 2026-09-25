import { describe, expect, it } from 'vitest';
import { checkNumbers, normalizeNumber, tokenizeNumbers } from '../src/bots/numbers.js';

// Spec §7.4 requires these three cases by name.
describe('§7.4 required cases', () => {
  it('rejects a fake cricket score with no source', () => {
    const r = checkNumbers({ text: 'India 287/4 after 50 overs, Kohli 112*', mode: 'source_only', sourceText: null });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('unsourced_number');
    expect(r.offending).toEqual(['287/4', '50 overs', '112']);
  });

  it('allows a score that matches the source', () => {
    const source = 'India 287/4 in 50 overs at Rajkot; Kohli 112 not out\nIndia post a strong total.';
    const r = checkNumbers({ text: 'India finish on 287/4 per ESPNcricinfo. Kohli 112, what a knock!', mode: 'source_only', sourceText: source });
    expect(r).toEqual({ ok: true, offending: [] });
  });

  it('rejects market 1 output with a Nifty level', () => {
    const r = checkNumbers({ text: 'Nifty closed at 24,512 today after the RBI decision.', mode: 'none', sourceText: 'Nifty ends higher after RBI policy' });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('figure_in_no_numbers_mode');
  });
});

describe('source_only', () => {
  it('catches one invented number among sourced ones', () => {
    const r = checkNumbers({ text: 'Rohit out for 12, India 45/2 (ESPN)', mode: 'source_only', sourceText: 'Rohit Sharma out for 12 as India slip to 45/3' });
    expect(r.ok).toBe(false);
    expect(r.offending).toEqual(['45/2']);
  });

  it('treats thousands separators, Indian grouping and trailing zeros as the same number', () => {
    expect(normalizeNumber('1,200')).toBe('1200');
    expect(normalizeNumber('12,34,567')).toBe('1234567');
    expect(normalizeNumber('8.50')).toBe('8.5');
    expect(normalizeNumber('05')).toBe('5');
    const r = checkNumbers({ text: 'Revenue of ₹1200 crore, up 8.5%', mode: 'source_only', sourceText: 'Revenue rose 8.50 per cent to Rs 1,200 crore' });
    expect(r.ok).toBe(true);
  });

  it('keeps list commas apart ("5, 6" is two numbers)', () => {
    expect(tokenizeNumbers('overs 5, 6 and 7').map((t) => t.value)).toEqual(['5', '6', '7']);
  });

  it('reads numbers as typed tokens', () => {
    const kinds = (t: string) => tokenizeNumbers(t).map((x) => `${x.kind}:${x.value}`);
    expect(kinds('India 287/4 after 50 overs, Kohli 112')).toEqual(['ratio:287/4', 'over:50', 'plain:112']);
    expect(kinds('45 for 3 at 7:30 in the 3rd T20I')).toEqual(['ratio:45/3', 'time:7:30', 'ordinal:3', 'name:t20i']);
    expect(kinds('Rs 1,200 crore, up 8.50 per cent, $2.5 and 500 rupees')).toEqual(['money:₹1200 crore', 'pct:8.5', 'money:$2.5', 'money:₹500']);
    expect(kinds('U19 side, IPL2026, 5G, Nifty 50, Section 144, 50K users')).toEqual([
      'name:u19', 'name:ipl2026', 'name:5g', 'name:nifty50', 'name:section144', 'qty:50 thousand',
    ]);
    expect(kinds('India ४५/३, ２８７/４, 𝟒𝟓/𝟑')).toEqual(['ratio:45/3', 'ratio:287/4', 'ratio:45/3']); // every script's digits
    expect(kinds('Towers 5')).toEqual(['plain:5']); // "rs" inside a word is not a rupee sign
  });

  // Found by adversarial review: digits recombined into figures the source never stated.
  it.each([
    ['a score assembled from "3rd" and "45"', 'India 45/3 after the powerplay', 'India vs WI, 3rd T20I: Kohli hits 45 as India win toss'],
    ['a score in the wrong order', 'Bumrah figures 45/3', 'Bumrah finishes with 3/45'],
    ['a percentage made from overs', 'Revenue up 8.5% per ET', 'India reach 60 in 8.5 overs'],
    ['rupees made from points', 'A ₹500 crore deal', 'Sensex falls 500 points'],
    ['a plain number taken from an ordinal', 'Three wickets, 3 in all', 'Rohit out in the 3rd over'],
  ])('rejects %s', (_label, text, source) => {
    expect(checkNumbers({ text, mode: 'source_only', sourceText: source }).ok).toBe(false);
  });

  // Found by the recheck audit (2026-09-25).
  it.each([
    ['a margin taken from "T20I"', 'India won by 20 runs', 'India vs WI, 3rd T20I: India win toss'],
    ['a figure taken from "U19"', '19 wickets fell', 'India U19 squad named'],
    ["a figure taken from the source's label", 'Raised 42 crore', 'Startup raises seed round\nInc42'],
    ['a figure taken from an index name', '50 runs off the last over', 'Nifty 50 closes higher'],
    ['a million turned into a billion', 'Funding of $5 billion', 'Startup raises $5 million'],
    ['lakh turned into crore', '₹500 crore deal', 'A ₹500 lakh deal'],
    ['a bare number given a magnitude', '50K users', 'Now has 50 users'],
    ['non-Latin digits with no source', 'India ४५/३', null],
    ['fullwidth digits', 'India ２８７/４', 'Toss news'],
    ['a swapped score hidden by extra spaces', 'India 45  /  3', 'Bumrah takes 3/45'],
    ['a swapped score behind an em dash', 'India 45 — 3', 'Bumrah takes 3/45'],
  ])('rejects %s', (_label, text, source) => {
    expect(checkNumbers({ text, mode: 'source_only', sourceText: source }).ok).toBe(false);
  });

  it('still accepts names, scripts and magnitudes that match the source', () => {
    const ok = (text: string, source: string) => checkNumbers({ text, mode: 'source_only', sourceText: source }).ok;
    expect(ok('A ₹1,200 crore deal (Mint)', 'Firm signs Rs 1,200 crore deal')).toBe(true);
    expect(ok('3rd T20I tonight', 'Preview: 3rd T20I at Rajkot')).toBe(true);
    expect(ok('India ४५/३', 'India 45/3 at lunch')).toBe(true);
    expect(ok('Raised $5 million (Inc42)', 'Startup raises $5 mn\nInc42')).toBe(true);
  });

  it('accepts the same figure in a different but equivalent notation', () => {
    const ok = (text: string, source: string) => checkNumbers({ text, mode: 'source_only', sourceText: source }).ok;
    expect(ok('India 287/4', 'India 287-4 at stumps')).toBe(true);
    expect(ok('Kohli scored 112 as India made 287', 'India 287/4; Kohli 112')).toBe(true); // parts of a stated score
    expect(ok('a 50-over game', 'The match is 50 overs a side')).toBe(true);
  });

  it("counts the source's own label and ignores URLs", () => {
    expect(checkNumbers({ text: 'Big raise for the team, per Inc42', mode: 'source_only', sourceText: 'Startup raises seed round\nInc42' }).ok).toBe(true);
    expect(checkNumbers({ text: 'Toss news: https://example.com/story-1453311', mode: 'source_only', sourceText: 'Toss news' }).ok).toBe(true);
  });

  it('allows a reply to repeat a number from the post it answers, when a source is attached', () => {
    const r = checkNumbers({
      text: 'That 45 came off just 30 balls.',
      mode: 'source_only',
      sourceText: 'Gill smashes 45 as India chase',
      targetText: 'Gill 45 off 30, unreal',
    });
    expect(r.ok).toBe(true);
  });

  it('no source item → no numbers at all, even ones in the target post', () => {
    const r = checkNumbers({ text: 'Agree, 45 off 30 is special.', mode: 'source_only', sourceText: null, targetText: 'Gill 45 off 30' });
    expect(r.ok).toBe(false);
  });

  it('passes text with no numbers whatever the source', () => {
    expect(checkNumbers({ text: 'What a finish tonight!', mode: 'source_only', sourceText: null }).ok).toBe(true);
  });

  it('counts digits hidden in hashtags', () => {
    expect(checkNumbers({ text: 'Big night #IPL2026', mode: 'source_only', sourceText: 'IPL final tonight' }).ok).toBe(false);
  });
});

describe("numbers_mode 'none' (market 1)", () => {
  const title = 'Zee5 shares slide after weak quarter; Nifty above 25K';
  const none = (text: string) => checkNumbers({ text, mode: 'none', sourceText: title, sourceTitle: title });

  it('allows the what and the why, with no figures', () => {
    expect(none('Zee5 shares fell sharply after weaker results, per Reuters. Margins are the worry.').ok).toBe(true);
  });
  it('allows a letters-first name or ticker with digits only when it is copied from the source title', () => {
    expect(none('Zee5 is in focus today.').ok).toBe(true);
    expect(none('Paytm2 is in focus today.').ok).toBe(false); // not in the title
    expect(none('7-Eleven is in focus today.').ok).toBe(false); // digits first
  });
  // Found by adversarial review: figures glued to letters and copied from the title.
  it.each(['Nifty holds above 25K as banks rally', 'Sensex crosses 80k', 'A Rs500cr deal', 'Up 2.4K', 'At a 52-week low', 'Deal worth 3M'])(
    'rejects "%s" even when the figure is in the title',
    (text) => {
      const t = 'Nifty above 25K; Sensex crosses 80K; Rs500cr deal; up $2.4K; 52-week low; 3M deal';
      expect(checkNumbers({ text, mode: 'none', sourceText: t, sourceTitle: t }).ok).toBe(false);
    },
  );
  it.each([
    ['a percentage', 'Shares fell 4% today'],
    ['a rupee figure', 'The stock lost ₹500 of value'],
    ['a dollar sign', 'Down to $90'],
    ['a spelled-out percentage', 'Shares fell five per cent'],
    ['points in words', 'The Sensex tanked hundreds of points'],
    ['a lakh-crore magnitude', 'Investors lost two lakh crore'],
    ['a bare digit', 'Down for the 3rd day'],
    ['per cent without a number word', 'a few per cent lower'],
  ])('rejects %s', (_label, text) => {
    const r = none(text);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('figure_in_no_numbers_mode');
  });
  it('allows "level" when no figure is attached', () => {
    expect(none('Markets touched a record level before sellers stepped in.').ok).toBe(true);
  });
  it('is deliberately conservative: a number word next to "points" reads as a figure even in "two points worth knowing"', () => {
    expect(none('Two points worth knowing about the move.').ok).toBe(false);
  });
});
