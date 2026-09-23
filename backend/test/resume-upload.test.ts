import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { deflateRawSync } from 'node:zlib';
import { makeApp, signup, type TestUser } from './helpers.js';
import { extractDocxText, extractPdfText, extractResumeText, resumeFileType } from '../src/lib/resumeExtract.js';

const BASE = '/api/v1';

const RESUME_LINES = [
  'JANE DOE',
  'Senior Software Engineer at Northwind Labs',
  'jane.doe@example.com | github.com/janedoe',
  'SUMMARY',
  'Backend engineer with eight years building distributed systems in TypeScript and Go.',
  'EXPERIENCE',
  'Northwind Labs - Senior Software Engineer (2021 - Present)',
  'Led the migration of the billing pipeline to event sourcing.',
  'Acme Corp - Software Engineer (2018 - 2021)',
  'EDUCATION',
  'BSc Computer Science, University of Bristol, 2014 - 2018',
  'SKILLS',
  'TypeScript, Go, PostgreSQL, Kubernetes, Terraform',
];
const RESUME_TEXT = RESUME_LINES.join('\n');

/**
 * A minimal but *structurally complete* one-page PDF — xref table, MediaBox and
 * a font resource included. pdf.js is not a regex over the file: it resolves
 * the document properly, so a PDF missing its cross-reference table exercises
 * its damaged-file recovery rather than the path a real resume takes.
 */
function makePdf(lines: string[]): Buffer {
  const escaped = lines.map((l) => l.replace(/([()\\])/g, '\\$1'));
  const content = escaped.map((l, i) => `BT /F1 12 Tf 72 ${700 - i * 16} Td (${l}) Tj ET`).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

/**
 * A minimal .docx: a ZIP carrying `word/document.xml`, deflated — the same
 * shape and compression method Word's own output uses.
 */
function makeDocx(lines: string[]): Buffer {
  const body = lines
    .map((l) => `<w:p><w:r><w:t>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`)
    .join('');
  const xml = Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`,
    'utf8',
  );
  const name = Buffer.from('word/document.xml', 'utf8');
  const compressed = deflateRawSync(xml);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8); // deflate
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(xml.length, 22);
  local.writeUInt16LE(name.length, 26);
  const localBlock = Buffer.concat([local, name, compressed]);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10); // deflate
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(xml.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42); // local header offset
  const centralBlock = Buffer.concat([central, name]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralBlock.length, 12);
  eocd.writeUInt32LE(localBlock.length, 16);

  return Buffer.concat([localBlock, centralBlock, eocd]);
}

function multipart(filename: string, content: Buffer) {
  const boundary = '----lokipsResumeBoundary';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: application/octet-stream\r\n\r\n`,
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('resume extraction', () => {
  it('recognises the file types both clients offer', () => {
    expect(resumeFileType('cv.pdf')).toBe('pdf');
    expect(resumeFileType('CV.PDF')).toBe('pdf');
    expect(resumeFileType('resume.docx')).toBe('docx');
    expect(resumeFileType('notes.txt')).toBe('text');
    // A photo or screenshot of a resume — no text layer, read by the model.
    expect(resumeFileType('resume.png')).toBe('image');
    expect(resumeFileType('resume.JPG')).toBe('image');
    // .doc is the old binary format; neither client accepts it either.
    expect(resumeFileType('resume.doc')).toBeNull();
    expect(resumeFileType('resume')).toBeNull();
  });

  it('reports an image as having no text layer rather than pretending to read one', async () => {
    const out = await extractResumeText(Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'image');
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe('unsupported');
  });

  it('pulls text out of a PDF, keeping the line structure', async () => {
    const text = await extractPdfText(makePdf(RESUME_LINES));
    expect(text).toContain('JANE DOE');
    expect(text).toContain('Northwind Labs');
    expect(text).toContain('University of Bristol');
    // One line per visual line — the parser leans on this to tell one role,
    // date range or bullet from the next.
    expect(text.split('\n').length).toBe(RESUME_LINES.length);
  });

  it('pulls text out of a DOCX, keeping the line structure', () => {
    const text = extractDocxText(makeDocx(RESUME_LINES));
    expect(text).toContain('JANE DOE');
    expect(text).toContain('TypeScript, Go, PostgreSQL');
    expect(text.split('\n').length).toBe(RESUME_LINES.length);
  });

  it('decodes XML entities rather than leaking them into the text', () => {
    const text = extractDocxText(makeDocx(['Research & Development', 'A < B']));
    expect(text).toContain('Research & Development');
    expect(text).toContain('A < B');
    expect(text).not.toContain('&amp;');
  });

  it('reports an image-only PDF as unreadable instead of returning noise', async () => {
    // A valid one-page PDF with no text operators at all — i.e. a scan whose
    // page is a single image.
    const out = await extractResumeText(makePdf([]), 'pdf');
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.reason).toBe('unreadable');
      expect(out.message).toMatch(/scan or image-only/i);
    }
  });

  it('reports something that is not a PDF at all as unreadable, without throwing', async () => {
    const out = await extractResumeText(Buffer.from('this is definitely not a pdf'), 'pdf');
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe('unreadable');
  });

  it('extracts plain text files directly', async () => {
    const out = await extractResumeText(Buffer.from(RESUME_TEXT, 'utf8'), 'text');
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.text).toContain('Northwind Labs');
  });
});

describe('POST /professional/me/resume', () => {
  let app: FastifyInstance;
  let user: TestUser;

  beforeAll(async () => {
    app = await makeApp();
    user = await signup(app);
  });
  afterAll(async () => {
    await app.close();
  });

  async function upload(filename: string, content: Buffer) {
    const { payload, headers } = multipart(filename, content);
    return app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume`,
      headers: { ...headers, ...user.auth },
      payload,
    });
  }

  it('accepts a PDF and answers in the shape both clients already model', async () => {
    const res = await upload('jane_cv.pdf', makePdf(RESUME_LINES));
    expect(res.statusCode).toBe(200);
    const body = res.json();
    // ResumeParseResult — web `lib/api/professional.ts`, Android `Professional.kt`.
    expect(Object.keys(body).sort()).toEqual(['data', 'message', 'ok', 'parsed', 'resumeName']);
    expect(body.ok).toBe(true);
    expect(body.resumeName).toBe('jane_cv.pdf');
    expect(typeof body.parsed).toBe('boolean');
    expect(typeof body.message).toBe('string');
    // No OPENAI_API_KEY in tests, so the AI pass is unavailable and `data` is
    // null with an explanatory message — extraction itself still succeeded,
    // which is what the absence of the unreadable message proves.
    expect(body.message).not.toMatch(/scan or image-only/i);
  });

  it('accepts a DOCX', async () => {
    const res = await upload('jane_cv.docx', makeDocx(RESUME_LINES));
    expect(res.statusCode).toBe(200);
    expect(res.json().resumeName).toBe('jane_cv.docx');
    expect(res.json().message).not.toMatch(/couldn't read text/i);
  });

  it('sends a PDF with no text layer to the model rather than giving up on it', async () => {
    // This is the AI/design-tool export and the scan: a valid PDF whose page
    // carries no text. Text extraction finds nothing, so the file itself goes
    // to the model — the whole point of the endpoint.
    const res = await upload('scan.pdf', makePdf([]));
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    // No OPENAI_API_KEY in tests, so the model leg reports itself unavailable.
    // What matters is that it is NOT the old dead-end "this is a scan, give up":
    // with a key configured, this same request goes to the model.
    expect(body.parsed).toBe(false);
    expect(body.data).toBeNull();
    expect(body.message).not.toMatch(/scan or image-only/i);
    // The label still updates — the user really did pick this file.
    expect(body.resumeName).toBe('scan.pdf');
  });

  it('accepts a photo or screenshot of a resume', async () => {
    // A PNG has no text layer at all; it goes straight to the model.
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(64),
    ]);
    const res = await upload('resume_photo.png', png);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(['data', 'message', 'ok', 'parsed', 'resumeName']);
    expect(body.resumeName).toBe('resume_photo.png');
  });

  it('rejects an unsupported file type and a missing file', async () => {
    const wrongType = await upload('resume.doc', Buffer.from('old binary word format'));
    expect(wrongType.statusCode).toBe(400);
    expect(wrongType.json().message).toMatch(/PDF, DOCX, or an image/i);

    const noFile = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume`,
      headers: { 'content-type': 'application/json', ...user.auth },
      payload: {},
    });
    expect(noFile.statusCode).toBe(400);
  });

  it('requires authentication', async () => {
    const { payload, headers } = multipart('jane_cv.pdf', makePdf(RESUME_LINES));
    const res = await app.inject({ method: 'POST', url: `${BASE}/professional/me/resume`, headers, payload });
    expect(res.statusCode).toBe(401);
  });

  it('strips a traversal filename down to a bare label', async () => {
    const res = await upload('../../../etc/passwd.pdf', makePdf(RESUME_LINES));
    expect(res.statusCode).toBe(200);
    expect(res.json().resumeName).toBe('passwd.pdf');
  });

  it('stores no resume file — only the label and timestamp', async () => {
    await upload('jane_cv.pdf', makePdf(RESUME_LINES));
    const me = await app.inject({ method: 'GET', url: `${BASE}/professional/me`, headers: user.auth });
    expect(me.statusCode).toBe(200);
    const body = me.json();
    expect(body.resumeName).toBe('jane_cv.pdf');
    // No URL or path to the file anywhere in the payload, because there is no
    // file (checklist 4.4).
    expect(JSON.stringify(body)).not.toMatch(/resumeUrl|\/uploads\/|private:/);
  });

  it('the text endpoint the shipped clients call still works', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `${BASE}/professional/me/resume/parse`,
      headers: user.auth,
      payload: { text: RESUME_TEXT, fileName: 'legacy_cv.pdf' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Object.keys(body).sort()).toEqual(['data', 'message', 'ok', 'parsed', 'resumeName']);
    expect(body.resumeName).toBe('legacy_cv.pdf');
  });
});
