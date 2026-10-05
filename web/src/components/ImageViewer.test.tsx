import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImageViewer } from './ImageViewer';

const photo = () => screen.getByTestId('zoomable-photo');
const scaleOf = (el: HTMLElement) => Number(/scale\(([\d.]+)\)/.exec(el.style.transform)?.[1]);

describe('full-screen photo viewer (B8, B9, P-m)', () => {
  it('double-click zooms in on the photo and back out', () => {
    render(<ImageViewer src="https://x/p.jpg" onClose={vi.fn()} />);
    expect(scaleOf(photo())).toBe(1);
    fireEvent.pointerDown(photo(), { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 });
    fireEvent.pointerUp(photo(), { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 });
    fireEvent.doubleClick(photo(), { clientX: 100, clientY: 100 });
    expect(scaleOf(photo())).toBe(2.5);
    fireEvent.doubleClick(photo(), { clientX: 100, clientY: 100 });
    expect(scaleOf(photo())).toBe(1);
  });

  it('a touch double-tap zooms', () => {
    render(<ImageViewer src="https://x/p.jpg" onClose={vi.fn()} />);
    for (let i = 0; i < 2; i++) {
      fireEvent.pointerDown(photo(), { pointerId: i + 1, pointerType: 'touch', clientX: 50, clientY: 60 });
      fireEvent.pointerUp(photo(), { pointerId: i + 1, pointerType: 'touch', clientX: 50, clientY: 60 });
    }
    expect(scaleOf(photo())).toBe(2.5);
  });

  it('a swipe down dismisses the un-zoomed photo; a short one springs back', () => {
    const onClose = vi.fn();
    render(<ImageViewer src="https://x/p.jpg" onClose={onClose} />);
    fireEvent.pointerDown(photo(), { pointerId: 1, pointerType: 'touch', clientX: 50, clientY: 100 });
    fireEvent.pointerMove(photo(), { pointerId: 1, pointerType: 'touch', clientX: 50, clientY: 140 });
    expect(photo().style.transform).toContain('translate(0px, 40px)');
    fireEvent.pointerUp(photo(), { pointerId: 1, pointerType: 'touch', clientX: 50, clientY: 140 });
    expect(onClose).not.toHaveBeenCalled();
    expect(photo().style.transform).toContain('translate(0px, 0px)');
    fireEvent.pointerDown(photo(), { pointerId: 2, pointerType: 'touch', clientX: 50, clientY: 100 });
    fireEvent.pointerMove(photo(), { pointerId: 2, pointerType: 'touch', clientX: 50, clientY: 300 });
    fireEvent.pointerUp(photo(), { pointerId: 2, pointerType: 'touch', clientX: 50, clientY: 300 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes from the X, Esc and a tap beside the photo', () => {
    const onClose = vi.fn();
    render(<ImageViewer src="https://x/p.jpg" onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('a profile picture opens as a large circle, not the zoomable photo', () => {
    render(<ImageViewer src="https://x/a.jpg" round alt="Bob" onClose={vi.fn()} />);
    expect(screen.getByRole('img', { name: 'Bob' })).toHaveClass('rounded-full');
    expect(screen.queryByTestId('zoomable-photo')).toBeNull();
  });
});
