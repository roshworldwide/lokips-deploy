/**
 * Display names can't carry tick or badge symbols: they would pass for the
 * verified seal or a plan badge drawn beside the name. The iOS profile editor
 * (builds 51+) refuses the same set before sending and shows this exact text.
 *
 * Compared after NFKC, as the app does, on every code point — so "✔️" (with
 * its variation selector) and look-alikes that fold into these all count.
 */
export const NAME_RULE_MESSAGE = "Names can't include check marks or badge symbols.";

const BADGE_SYMBOLS = new Set([0x2713, 0x2714, 0x2705, 0x2611, 0x1f5f8, 0x1f5f9, 0x221a, 0x1f535, 0x1f4a0]);

export function nameHasBadgeSymbols(name: string): boolean {
  for (const ch of name.normalize('NFKC')) {
    if (BADGE_SYMBOLS.has(ch.codePointAt(0)!)) return true;
  }
  return false;
}
