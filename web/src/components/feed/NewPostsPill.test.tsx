import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NewPostsPill, newPostsLabel } from './NewPostsPill';

const author = (n: number) => ({ id: `u${n}`, name: `User ${n}`, username: `user${n}`, avatar: null });

describe('the "N new posts" pill', () => {
  it('counts like Twitter, capped at 99+', () => {
    expect(newPostsLabel(1)).toBe('1 new post');
    expect(newPostsLabel(7)).toBe('7 new posts');
    expect(newPostsLabel(99)).toBe('99 new posts');
    expect(newPostsLabel(100)).toBe('99+ new posts');
    expect(newPostsLabel(4321)).toBe('99+ new posts');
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
