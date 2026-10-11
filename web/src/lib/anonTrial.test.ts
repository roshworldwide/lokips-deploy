import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { consumeTrial, resetTrials, trialExhausted, trialRemaining, trialUsed } from './anonTrial';

describe('the signed-out free-use allowance', () => {
  beforeEach(() => {
    localStorage.clear();
    resetTrials();
  });

  it('starts with one use of each allowance', () => {
    expect(trialUsed('webNetworkSearch')).toBe(0);
    expect(trialRemaining('webNetworkSearch')).toBe(1);
    expect(trialExhausted('webNetworkSearch')).toBe(false);
  });

  it('allows the first use and refuses the second', () => {
    expect(consumeTrial('webNetworkSearch')).toBe(true);
    expect(consumeTrial('webNetworkSearch')).toBe(false);
    expect(trialExhausted('webNetworkSearch')).toBe(true);
    expect(trialRemaining('webNetworkSearch')).toBe(0);
  });

  it('keeps the two allowances independent — a search does not spend the tool open', () => {
    expect(consumeTrial('webNetworkSearch')).toBe(true);
    expect(trialExhausted('toolOpen')).toBe(false);
    expect(consumeTrial('toolOpen')).toBe(true);
  });

  it('persists across a reload: the counter lives in localStorage, not memory', () => {
    consumeTrial('toolOpen');
    // A fresh read is all a reload amounts to for this module.
    expect(trialExhausted('toolOpen')).toBe(true);
    expect(localStorage.getItem('lokips_anon_trial_toolOpen')).toBe('1');
  });

  it('resetTrials clears every counter', () => {
    consumeTrial('webNetworkSearch');
    consumeTrial('toolOpen');
    resetTrials();
    expect(trialExhausted('webNetworkSearch')).toBe(false);
    expect(trialExhausted('toolOpen')).toBe(false);
  });

  it('ignores a corrupt stored value rather than locking the visitor out', () => {
    localStorage.setItem('lokips_anon_trial_toolOpen', 'not-a-number');
    expect(trialUsed('toolOpen')).toBe(0);
    expect(consumeTrial('toolOpen')).toBe(true);
  });

  describe('when localStorage is unavailable (private mode, blocked cookies)', () => {
    let getItem: typeof localStorage.getItem;
    let setItem: typeof localStorage.setItem;

    beforeEach(() => {
      getItem = localStorage.getItem;
      setItem = localStorage.setItem;
      localStorage.getItem = vi.fn(() => {
        throw new Error('denied');
      });
      localStorage.setItem = vi.fn(() => {
        throw new Error('denied');
      });
    });

    afterEach(() => {
      localStorage.getItem = getItem;
      localStorage.setItem = setItem;
    });

    it('gives the visitor the benefit of the doubt instead of throwing', () => {
      // A growth gate must never break the page, and an untrackable visitor
      // keeping their free look is the right way round.
      expect(() => trialUsed('toolOpen')).not.toThrow();
      expect(trialUsed('toolOpen')).toBe(0);
      expect(consumeTrial('toolOpen')).toBe(true);
    });
  });
});
