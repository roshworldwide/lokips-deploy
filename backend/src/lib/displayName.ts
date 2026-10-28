/**
 * Display names can't carry tick or badge symbols: they would pass for the
 * verified seal or a plan badge drawn beside the name. Nor can they carry the
 * status symbols people reach for instead: crowns, chess royalty, a shield,
 * medals and a gem. The iOS profile editor (DisplayNameRules in
 * NameWithBadges.swift) refuses the same set before sending and shows this
 * exact text — keep the two lists identical.
 *
 * Compared after NFKC, as the app does, on every code point — so "✔️" (with
 * its variation selector) and look-alikes that fold into these all count.
 */
export const NAME_RULE_MESSAGE = "Names can't include check marks or badge symbols.";

const BADGE_SYMBOLS = new Set([
  // Ticks and ballot boxes.
  0x2713, 0x2714, 0x2705, 0x2611, 0x1f5f8, 0x1f5f9, 0x221a,
  // The old badge shapes.
  0x1f535, 0x1f4a0,
  // Crowns and chess royalty.
  0x1f451, 0x2654, 0x2655, 0x265a, 0x265b,
  // Shield, medals, gem.
  0x1f6e1, 0x1f3c5, 0x1f396, 0x1f48e,
]);

export function nameHasBadgeSymbols(name: string): boolean {
  for (const ch of name.normalize('NFKC')) {
    if (BADGE_SYMBOLS.has(ch.codePointAt(0)!)) return true;
  }
  return false;
}
