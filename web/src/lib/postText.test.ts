import { describe, it, expect } from 'vitest';
import { splitFences } from './postText';

describe('splitFences', () => {
  it('pulls ```lang blocks out of post text, in order', () => {
    expect(splitFences('Test android 1\n```c\n#include <stdio.h>\nint main() {}\n```\nafter')).toEqual([
      { text: 'Test android 1\n' },
      { code: '#include <stdio.h>\nint main() {}', lang: 'c' },
      { text: '\nafter' },
    ]);
  });

  it('leaves plain text and an unclosed fence alone', () => {
    expect(splitFences('just #news and `inline`')).toEqual([{ text: 'just #news and `inline`' }]);
    expect(splitFences('cut at show more ```py\nprint(1)')).toEqual([{ text: 'cut at show more ```py\nprint(1)' }]);
  });
});
