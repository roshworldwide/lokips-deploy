import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { translate } from '@/contexts/LanguageContext';
import { NewPostsPill, newPostsLabel } from './NewPostsPill';

const author = (n: number) => ({ id: `u${n}`, name: `User ${n}`, username: `user${n}`, avatar: null });

// The real translate, bound to a language — so these assertions go through the
// catalogue rather than past it. A stub returning the fallback would pass even
// if the keys were missing, which is the one thing worth checking here.
const en = (k: string, d?: string, v?: Record<string, string | number>) => translate('en', k, d, v);
const hi = (k: string, d?: string, v?: Record<string, string | number>) => translate('hi', k, d, v);

describe('the "N new posts" pill', () => {
  it('counts like Twitter, capped at 99+', () => {
    expect(newPostsLabel(1, en)).toBe('1 new post');
    expect(newPostsLabel(7, en)).toBe('7 new posts');
    expect(newPostsLabel(99, en)).toBe('99 new posts');
    expect(newPostsLabel(100, en)).toBe('99+ new posts');
    expect(newPostsLabel(4321, en)).toBe('99+ new posts');
  });

  // The count is interpolated, not concatenated: a language that puts a
  // classifier on the numeral or inflects the noun has to own the whole
  // string. If the plural forms ever collapse back into `${count} + noun`,
  // this is what notices.
  it('translates each plural form as a whole string', () => {
    expect(newPostsLabel(1, hi)).toBe('1 नई पोस्ट');
    expect(newPostsLabel(7, hi)).toBe('7 नई पोस्ट');
    expect(newPostsLabel(100, hi)).toBe('99+ नई पोस्ट');
    expect(newPostsLabel(7, hi)).not.toContain('{count}');
  });

  it('shows up to three authors and reports a tap', () => {
    const onClick = vi.fn();
    render(<NewPostsPill summary={{ count: 150, authors: [author(1), author(2), author(3), author(4)] }} onClick={onClick} />);
    const pill = screen.getByRole('button', { name: 'Show 99+ new posts' });
    expect(pill).toHaveTextContent('99+ new posts');
    // Fallback initials stand in for the (missing) avatar images.
    expect(pill.querySelectorAll('[class*="ring-2"]')).toHaveLength(3);
    fireEvent.click(pill);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
