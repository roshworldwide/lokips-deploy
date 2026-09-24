import { randomInt } from 'node:crypto';

/** A source of uniform randomness in [0, 1). */
export interface Rng {
  next(): number;
}

// crypto.randomInt requires max - min < 2^48, so the span is 2^48 - 1.
const SPAN = 2 ** 48 - 1;

/**
 * Production randomness: the OS CSPRNG, so every night's schedule and every
 * target draw is independent of the last — stronger than the spec's "fresh
 * random seed every day", because there is no seed to repeat.
 */
export const cryptoRng: Rng = {
  next: () => randomInt(0, SPAN) / SPAN,
};

/** Deterministic randomness for tests only (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/** Uniform float in [lo, hi). */
export function uniform(rng: Rng, lo: number, hi: number): number {
  return lo + rng.next() * (hi - lo);
}

/** Uniform integer in [lo, hi] inclusive. */
export function intBetween(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rng.next() * (hi - lo + 1));
}

/** Fisher–Yates, in place. */
export function shuffle<T>(rng: Rng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Weighted random pick; returns undefined for an empty list or all-zero weights. */
export function weightedPick<T>(rng: Rng, items: T[], weight: (t: T) => number): T | undefined {
  const ws = items.map((t) => Math.max(0, weight(t)));
  const total = ws.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return undefined;
  let r = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}
