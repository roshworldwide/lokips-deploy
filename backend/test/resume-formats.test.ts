import { describe, it, expect } from 'vitest';
import { deflateRawSync, crc32 } from 'node:zlib';
import {
  extractDocxText,
  extractRtfText,
  resumeKindForExtension,
} from '../src/lib/resumeParse.js';

/**
 * The iOS resume picker offers PDF, Word, RTF, text and images, but the server
 * accepted only PDF and rejected everything else with "resume must be a PDF".
 * These cover the extraction paths that closed that gap (2026-08-28).
 */
describe('resume file formats', () => {
  it('maps every extension the picker offers to a reader', () => {
    expect(resumeKindForExtension('.pdf')).toBe('pdf');
    expect(resumeKindForExtension('.docx')).toBe('docx');
    expect(resumeKindForExtension('.rtf')).toBe('rtf');
    expect(resumeKindForExtension('.txt')).toBe('text');
    expect(resumeKindForExtension('.md')).toBe('text');
    expect(resumeKindForExtension('.PNG')).toBe('image');
    expect(resumeKindForExtension('.jpg')).toBe('image');
    expect(resumeKindForExtension('.jpeg')).toBe('image');
    expect(resumeKindForExtension('.webp')).toBe('image');
    // Still refused — these would just waste a model call.
    expect(resumeKindForExtension('.exe')).toBeNull();
    expect(resumeKindForExtension('.zip')).toBeNull();
    expect(resumeKindForExtension('')).toBeNull();
  });

  /** Build a minimal but structurally real .docx (ZIP with one entry). */
  function makeDocx(bodyXml: string): Buffer {
    const name = Buffer.from('word/document.xml', 'latin1');
    const content = Buffer.from(bodyXml, 'utf8');
    const deflated = deflateRawSync(content);
    const crc = crc32(content);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    const localBlock = Buffer.concat([local, name, deflated]);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10); // deflate
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(deflated.length, 20);
    cd.writeUInt32LE(content.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(0, 42); // local header offset
    const cdBlock = Buffer.concat([cd, name]);

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cdBlock.length, 12);
    eocd.writeUInt32LE(localBlock.length, 16);

    return Buffer.concat([localBlock, cdBlock, eocd]);
  }

  it('extracts paragraph text from a real .docx container', () => {
    const docx = makeDocx(
      '<?xml version="1.0"?><w:document><w:body>' +
        '<w:p><w:r><w:t>Aarav Sharma</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>Staff Engineer</w:t></w:r><w:tab/><w:r><w:t>Lokips</w:t></w:r></w:p>' +
        '<w:p><w:r><w:t>R&amp;D &lt;lead&gt;</w:t></w:r></w:p>' +
        '</w:body></w:document>',
    );
    const text = extractDocxText(docx);
    expect(text).toContain('Aarav Sharma');
    expect(text).toContain('Staff Engineer');
    expect(text).toContain('Lokips');
    // Entities decoded, tags gone.
    expect(text).toContain('R&D <lead>');
    expect(text).not.toContain('<w:');
    // Paragraphs became line breaks rather than running together.
    expect(text.split('\n').filter((l) => l.trim()).length).toBeGreaterThanOrEqual(3);
  });

  it('returns empty (rather than throwing) on a non-zip or truncated docx', () => {
    expect(extractDocxText(Buffer.from('not a zip at all'))).toBe('');
    expect(extractDocxText(Buffer.alloc(0))).toBe('');
    expect(extractDocxText(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]))).toBe('');
  });

  it('strips RTF control words down to readable text', () => {
    const rtf = Buffer.from(
      String.raw`{\rtf1\ansi\deff0{\fonttbl{\f0 Times;}}\f0\fs24 Aarav Sharma\par Staff Engineer\tab Lokips\par}`,
      'latin1',
    );
    const text = extractRtfText(rtf);
    expect(text).toContain('Aarav Sharma');
    expect(text).toContain('Staff Engineer');
    expect(text).toContain('Lokips');
    expect(text).not.toContain('\\rtf1');
    expect(text).not.toContain('fonttbl');
    expect(text).not.toContain('Times');
  });
});
