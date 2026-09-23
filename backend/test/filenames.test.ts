import { describe, expect, it } from 'vitest';
import { sanitizeFilename } from '../src/lib/filenames.js';
import { resumeFileType } from '../src/lib/resumeExtract.js';

/**
 * The extension has to survive sanitising, because every upload route decides
 * what a file IS by reading it back off the sanitised name.
 */
describe('sanitizeFilename', () => {
  // The exact name that broke resume import in production: a CDN export at 89
  // characters. A plain `.slice(0, 80)` cut the ".pdf" off, so the extension
  // check saw no extension and rejected a valid PDF as "not a PDF".
  const REAL_WORLD_LONG_NAME =
    '6a022661cc1f5a9db75bb765_67f4ca2e010ef510ea44b508_Simple_20ATS_20Resume_20Template_20.pdf';

  it('keeps the extension on a name longer than the cap', () => {
    expect(REAL_WORLD_LONG_NAME.length).toBeGreaterThan(80);
    const safe = sanitizeFilename(REAL_WORLD_LONG_NAME, 'resume');
    expect(safe.endsWith('.pdf')).toBe(true);
    expect(safe.length).toBeLessThanOrEqual(80);
    // …and the file is still recognised as the PDF it is.
    expect(resumeFileType(safe)).toBe('pdf');
  });

  it('still strips directory traversal, on either path convention', () => {
    expect(sanitizeFilename('../../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFilename('..\\..\\windows\\system32\\evil.zip')).toBe('evil.zip');
    expect(sanitizeFilename('/absolute/path/cv.docx')).toBe('cv.docx');
  });

  it('leaves an ordinary name alone', () => {
    expect(sanitizeFilename('resume.pdf')).toBe('resume.pdf');
    expect(sanitizeFilename('My CV (final).docx')).toBe('My_CV__final_.docx');
  });

  it('falls back rather than producing a hidden or empty name', () => {
    expect(sanitizeFilename('.hidden', 'resume')).toBe('hidden');
    expect(sanitizeFilename('', 'resume')).toBe('resume');
    expect(sanitizeFilename(undefined, 'resume')).toBe('resume');
    expect(sanitizeFilename('...', 'resume')).toBe('resume');
  });

  it('handles a name with no extension at all', () => {
    expect(sanitizeFilename('a'.repeat(120))).toBe('a'.repeat(80));
    expect(sanitizeFilename('noext')).toBe('noext');
  });

  it('handles multiple dots by keeping only the last segment as the extension', () => {
    const safe = sanitizeFilename(`${'x'.repeat(100)}.tar.gz`);
    expect(safe.endsWith('.gz')).toBe(true);
    expect(safe.length).toBeLessThanOrEqual(80);
  });
});
