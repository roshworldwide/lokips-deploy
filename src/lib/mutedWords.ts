/**
 * The viewer's muted words (Settings → Muted Words), stored on this device
 * under `lokips_muted_words` as a JSON array of strings.
 */
export const MUTED_WORDS_KEY = 'lokips_muted_words';

/** What `GET /feed` accepts in its `muted` parameter: at most this many entries… */
export const MUTED_WORDS_MAX = 50;
/** …each at most this many characters. */
export const MUTED_WORD_MAX_LENGTH = 60;

/** The saved muted words, cleaned up: trimmed, single-spaced, no blanks or repeats (ignoring case). */
export function readMutedWords(): string[] {
  let raw: unknown;
  try {
    raw = JSON.parse(localStorage.getItem(MUTED_WORDS_KEY) || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const word = entry.replace(/\s+/g, ' ').trim();
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push(word);
  }
  return out;
}

/**
 * The `muted` query parameter for `GET /feed`: the muted words joined by
 * "\n", within the server's limits, or `undefined` when there are none.
 * A longer entry is cut to its first 60 characters. Posts containing the whole
 * phrase also contain those, so they stay hidden.
 */
export function mutedWordsParam(): string | undefined {
  const words = readMutedWords()
    .map((w) => w.slice(0, MUTED_WORD_MAX_LENGTH).trim())
    .filter((w) => w.length > 0)
    .slice(0, MUTED_WORDS_MAX);
  return words.length > 0 ? words.join('\n') : undefined;
}
