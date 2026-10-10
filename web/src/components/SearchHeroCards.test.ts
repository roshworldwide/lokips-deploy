import { describe, it, expect } from 'vitest';
import { cardTags } from './SearchHeroCards';

// Same cases as Android HeroCardsTest — the two clients show the same chips.
describe('cardTags', () => {
  it('shows the hashtags first, then extra chips, de-duplicated ignoring case, max 4', () => {
    expect(cardTags({ hashtag: '#Delhi #Jantarmantar', chips: [] })).toEqual(['#Delhi', '#Jantarmantar']);
    expect(cardTags({ hashtag: 'Delhi, #CECresign', chips: ['#delhi', 'Politics', 'Live', 'Extra'] })).toEqual([
      '#Delhi',
      '#CECresign',
      'Politics',
      'Live',
    ]);
    expect(cardTags({ hashtag: null, chips: ['Finance', 'Mint'] })).toEqual(['Finance', 'Mint']);
  });
});
