import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BotBadge } from '@/components/BotBadge';

describe('BotBadge', () => {
  it('renders the server label with an "<label> account" accessible name', () => {
    render(<BotBadge isBot label="Bot" />);
    const badge = screen.getByTestId('bot-badge');
    expect(badge).toHaveTextContent('Bot');
    expect(screen.getByText('Bot account')).toHaveClass('sr-only');
    expect(badge).toHaveAttribute('title', 'Bot account');
  });

  it('renders nothing unless isBot is exactly true', () => {
    const { container, rerender } = render(<BotBadge isBot={false} label="Automated" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<BotBadge label="Automated" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<BotBadge isBot={null} label="Automated" />);
    expect(container).toBeEmptyDOMElement();
    // A truthy non-boolean is not the flag.
    rerender(<BotBadge isBot={'true' as unknown as boolean} label="Automated" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('falls back to "Automated" when the label is missing or blank', () => {
    const { rerender } = render(<BotBadge isBot />);
    expect(screen.getByTestId('bot-badge')).toHaveTextContent('Automated');
    rerender(<BotBadge isBot label="" />);
    expect(screen.getByTestId('bot-badge')).toHaveTextContent('Automated');
    rerender(<BotBadge isBot label="   " />);
    expect(screen.getByText('Automated account')).toBeInTheDocument();
    rerender(<BotBadge isBot label={null} />);
    expect(screen.getByTestId('bot-badge')).toHaveTextContent('Automated');
    rerender(<BotBadge isBot label="  AI  " />);
    expect(screen.getByText('AI account')).toBeInTheDocument();
  });

  it('is a <span>, so it is valid inside the notification row <p>', () => {
    render(<p data-testid="row">Alice <BotBadge isBot label="Automated" /> liked your post</p>);
    const badge = screen.getByTestId('bot-badge');
    expect(badge.tagName).toBe('SPAN');
    expect(badge.querySelector('div, p')).toBeNull();
    expect(screen.getByTestId('row')).toContainElement(badge);
  });
});
