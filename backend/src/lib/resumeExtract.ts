import { inflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';


/**
 * Server-side resume text extraction — PDF, DOCX and plain text.
 *
 * The clients each carry their own extractor (web: pdfjs-dist + mammoth;
 * Android: PdfBox + a ZipInputStream), which means three implementations of the
 * same job that fail in three different ways and drift apart. This is the one
 * the API uses so a client can simply post the file and be done.
 *
 * PDF goes through `pdfjs-dist` — the same engine, at the same major version,
 * the web client already extracts with, so a file that imports in the browser
 * imports here. A hand-rolled decoder was tried first and is not viable: real
 * resumes are not simple PDFs. Tested against actual documents, the content
 * streams came back ASCII85-wrapped (`/Filter [/ASCII85Decode /FlateDecode]`),
 * and that is only the first layer — object streams, LZW, and CID fonts whose
 * `Tj` operands are glyph indices needing the font's ToUnicode CMap to become
 * letters are all routine. Reimplementing that is reimplementing pdf.js, badly.
 *
 * DOCX is handled directly: it is a ZIP holding `word/document.xml`, which is a
 * well-specified format needing an inflate and a tag strip, not a library.
 */

export type ResumeFileType = 'pdf' | 'docx' | 'text' | 'image';

export type ExtractOutcome =
  | { ok: true; text: string }
  | { ok: false; reason: 'unsupported' | 'unreadable' | 'encrypted'; message: string };

/** Shortest extraction we'll treat as a real resume rather than stray glyphs. */
const MIN_USEFUL_CHARS = 120;

/** Pages beyond this are ignored — a resume is not a book, and this bounds the work. */
const MAX_PAGES = 30;

export function resumeFileType(filename: string): ResumeFileType | null {
  const dot = filename.lastIndexOf('.');
  const ext = dot === -1 ? '' : filename.slice(dot).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.docx') return 'docx';
  if (ext === '.txt' || ext === '.md' || ext === '.rtf') return 'text';
  // A photo or screenshot of a resume has no text to extract at all — it goes
  // straight to the model, which is the same path an image-only PDF takes.
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') return 'image';
  return null;
}

/** Collapse the whitespace an extractor inevitably produces. */
function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ─── PDF ─────────────────────────────────────────────────────────────────────

type TextItem = { str?: string; hasEOL?: boolean };

/**
 * pdf.js ships a browser build and a `legacy` build; the legacy one is the one
 * without DOM assumptions, which is what runs under Node. Imported lazily so
 * the cost lands on the first resume upload rather than on every boot of a
 * process that may never see one.
 */
async function getPdfjs() {
  return import('pdfjs-dist/legacy/build/pdf.mjs');
}

/**
 * pdf.js loads two kinds of data file from disk at extraction time, and warns
 * (then degrades) when it cannot find them:
 *
 *   standard_fonts/  metrics for the base-14 fonts. A PDF that references
 *                    Helvetica rather than embedding it needs these for its
 *                    glyphs to map back to characters.
 *   cmaps/           character maps for CID-keyed fonts — the difference
 *                    between reading a CJK resume and getting mojibake.
 *
 * Both ship inside the package, so they are resolved relative to it rather
 * than assumed to sit next to our own build output — `dist/` does not contain
 * them, and hardcoding `node_modules/...` breaks under any hoisting layout.
 * The trailing slash is required: pdf.js concatenates a filename onto these.
 */
const pdfAssetRoot = (() => {
  try {
    const pkg = createRequire(import.meta.url).resolve('pdfjs-dist/package.json');
    return dirname(pkg);
  } catch {
    return null;
  }
})();

/**
 * Under Node, pdf.js reads these with `fs`, so it wants a plain path — a
 * `file://` URL is passed straight through and fails to open. Forward slashes
 * work on every platform Node runs on, Windows included.
 */
function assetPath(sub: string): string | undefined {
  if (!pdfAssetRoot) return undefined;
  return `${join(pdfAssetRoot, sub).replace(/\\/g, '/')}/`;
}

/** A PDF that needs a password — a distinct problem with a distinct fix. */
export class EncryptedPdfError extends Error {}

/**
 * Extract the text of a PDF, one line per visual line.
 *
 * `hasEOL` is pdf.js telling us a text run ended a line. Honouring it matters:
 * resumes lean on line structure to separate roles, dates and bullets, and a
 * flattened wall of text measurably degrades what the model can pull out.
 */
export async function extractPdfText(buf: Buffer): Promise<string> {
  const pdfjs = await getPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(buf),
    // No fonts to render and no scripts to run — this is a text extraction, and
    // an uploaded file is untrusted input.
    disableFontFace: true,
    isEvalSupported: false,
    useSystemFonts: false,
    standardFontDataUrl: assetPath('standard_fonts'),
    cMapUrl: assetPath('cmaps'),
    cMapPacked: true,
  });

  let doc: Awaited<typeof task.promise>;
  try {
    doc = await task.promise;
  } catch (err) {
    if ((err as { name?: string })?.name === 'PasswordException') throw new EncryptedPdfError();
    throw err;
  }

  try {
    const lines: string[] = [];
    const pages = Math.min(doc.numPages, MAX_PAGES);
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = '';
      for (const item of content.items as TextItem[]) {
        if (typeof item.str !== 'string') continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = '';
        }
      }
      if (line) lines.push(line);
      page.cleanup();
    }
    return tidy(lines.join('\n'));
  } finally {
    await doc.destroy();
  }
}

// ─── DOCX ────────────────────────────────────────────────────────────────────

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;

/**
 * Read one file out of a ZIP by name, via the central directory.
 *
 * The central directory is used rather than scanning local headers because a
 * streamed ZIP writes its sizes into a trailing data descriptor and leaves
 * zeros in the local header — the central entry always has the real values.
 */
function readZipEntry(buf: Buffer, wanted: string): Buffer | null {
  let eocd = -1;
  const floor = Math.max(0, buf.length - (0xffff + 22));
  for (let i = buf.length - 22; i >= floor; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return null;

  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);

  for (let i = 0; i < count; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== CEN_SIG) return null;
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');

    if (name === wanted) {
      // The local header repeats the name and carries its OWN extra-field
      // length, which routinely differs from the central one — reusing the
      // central value here is the classic way to land mid-data.
      if (localOffset + 30 > buf.length) return null;
      const localNameLen = buf.readUInt16LE(localOffset + 26);
      const localExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      const data = buf.subarray(start, start + compressedSize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) {
        try {
          return inflateRawSync(data);
        } catch {
          return null;
        }
      }
      return null; // some other compression method — not worth supporting
    }
    offset = offset + 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const XML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

/**
 * A .docx is a ZIP whose `word/document.xml` holds the body. Paragraph and
 * break elements become newlines so the parser still sees the document's line
 * structure, for the same reason `hasEOL` is honoured for PDFs.
 */
export function extractDocxText(buf: Buffer): string {
  const xml = readZipEntry(buf, 'word/document.xml');
  if (!xml) return '';
  return tidy(
    xml
      .toString('utf8')
      .replace(/<w:tab\b[^>]*\/?>/g, '\t')
      .replace(/<w:br\b[^>]*\/?>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => XML_ENTITIES[e] ?? e)
      .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16))),
  );
}

// ─── Entry point ─────────────────────────────────────────────────────────────

/**
 * Extract plain text from a resume file. The failure branches carry the message
 * the user should see: "this is a scan", "this needs a password" and "this is an
 * old .doc" need three different fixes, and returning an empty string for all
 * three is how someone ends up retrying the same broken file.
 */
export async function extractResumeText(buf: Buffer, type: ResumeFileType): Promise<ExtractOutcome> {
  let text = '';
  try {
    if (type === 'image') {
      // Nothing to extract — an image has no text layer by definition. The
      // caller sends it to the model instead.
      return {
        ok: false,
        reason: 'unsupported',
        message: 'Images carry no text layer; read this one with the model instead.',
      };
    }
    if (type === 'pdf') {
      text = await extractPdfText(buf);
    } else if (type === 'docx') {
      text = extractDocxText(buf);
    } else {
      text = tidy(buf.toString('utf8'));
    }
  } catch (err) {
    if (err instanceof EncryptedPdfError) {
      return {
        ok: false,
        reason: 'encrypted',
        message:
          "That PDF is password-protected, so we can't read it. Save an unprotected copy and upload that instead.",
      };
    }
    text = '';
  }

  if (text.length < MIN_USEFUL_CHARS) {
    return {
      ok: false,
      reason: 'unreadable',
      message:
        type === 'pdf'
          ? "We couldn't read text from this PDF (it may be a scan or image-only). Upload a text-based PDF, or fill the fields in manually."
          : "We couldn't read text from that document. Save it as a PDF or .docx and upload it again, or fill the fields in manually.",
    };
  }
  return { ok: true, text };
}
