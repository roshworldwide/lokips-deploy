import { basename } from 'node:path';

/** Longest filename we keep. Long enough to stay recognisable to the user. */
const MAX_NAME_LENGTH = 80;

/**
 * Reduce a client-supplied filename to a bare, traversal-free basename, capped
 * in length **without ever losing the extension**.
 *
 * The extension is preserved deliberately, because every caller decides what a
 * file IS by looking at it. A naive `.slice(0, 80)` truncates the extension off
 * any longer name — and CDN-exported filenames routinely run past 80 characters
 * (`6a022661…_67f4ca2e…_Simple_20ATS_20Resume_20Template_20.pdf` is 89) — so a
 * perfectly valid PDF arrives, gets renamed to something with no extension at
 * all, and is rejected as "not a PDF". The user sees a file they can see is a
 * PDF being refused for not being one.
 *
 * `basename` strips POSIX directories; the backslash pass handles Windows-style
 * `..\..\etc` names, which POSIX `basename` treats as one path segment and
 * would otherwise pass through intact.
 */
export function sanitizeFilename(raw: string | undefined, fallback = 'upload'): string {
  const flattened = (raw || fallback).replace(/\\/g, '/');
  const cleaned = basename(flattened)
    .replace(/[^\w.\-]/g, '_')
    // A leading dot would make this a hidden file, and `.pdf` alone is an
    // extension with no name.
    .replace(/^\.+/, '');

  const dot = cleaned.lastIndexOf('.');
  // A "." at position 0 is not an extension — `^\.+` already stripped those,
  // but a name that was ENTIRELY dots reduces to "" and lands here.
  if (dot <= 0) return cleaned.slice(0, MAX_NAME_LENGTH) || fallback;

  const ext = cleaned.slice(dot);
  const stem = cleaned.slice(0, dot);
  // An absurd extension (no real one is 30+ chars) is not worth protecting at
  // the cost of the whole name; fall back to a plain truncation.
  if (ext.length >= MAX_NAME_LENGTH) return cleaned.slice(0, MAX_NAME_LENGTH) || fallback;

  return (stem.slice(0, MAX_NAME_LENGTH - ext.length) + ext) || fallback;
}
