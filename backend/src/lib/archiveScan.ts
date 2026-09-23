import { BadRequest } from './errors.js';

/**
 * Lightweight inspection of uploaded ZIP archives (checklist 4.5, Malware Risk).
 *
 * Full antivirus is out of scope for the API process — this is the cheap,
 * deterministic half of the problem: an archive is a container, and the two
 * things that make one dangerous *before* anyone scans its contents are the
 * entry NAMES (a "zip slip" path that escapes the extraction root the moment a
 * user unpacks the project on their own machine) and entry TYPES (a Windows
 * executable or script shipped inside a "project library").
 *
 * Both are readable from the central directory without decompressing anything,
 * so this costs a single pass over a few KB regardless of archive size, and it
 * cannot be defeated by a compression bomb.
 *
 * Deliberately NOT a virus scanner. If real scanning is wanted later, the hook
 * is `scanArchive` — hand the buffer to ClamAV/VirusTotal here and keep these
 * structural checks as the first gate.
 */

/** End-of-central-directory signature: 'PK\x05\x06'. */
const EOCD_SIG = 0x06054b50;
/** Central-directory file header signature: 'PK\x01\x02'. */
const CEN_SIG = 0x02014b50;

/** ZIP-family extensions we actually parse. Other archives are size-capped only. */
export const ZIP_EXT = new Set(['.zip']);

/**
 * Extensions that must never appear INSIDE an uploaded project archive. These
 * are the ones a file manager will happily execute on a double-click; source
 * files (.js/.py/.sh) are allowed because a code library is the whole point.
 */
const BLOCKED_ENTRY_EXT = new Set([
  '.exe', '.dll', '.scr', '.com', '.pif', '.cpl', '.msi', '.msp', '.jar',
  '.bat', '.cmd', '.vbs', '.vbe', '.js.exe', '.jse', '.wsf', '.wsh',
  '.ps1', '.psm1', '.hta', '.reg', '.lnk', '.app', '.dmg', '.deb', '.rpm',
]);

/** Hard ceiling on entry count — a directory of 200k files is not a project. */
const MAX_ENTRIES = 20_000;

/**
 * A single decompressed entry larger than this, or a total larger than
 * `MAX_TOTAL_UNCOMPRESSED`, is refused as a decompression bomb. Both figures
 * come from the archive's own metadata, so no decompression happens here; a
 * lying header is caught by whoever eventually extracts it.
 */
const MAX_ENTRY_UNCOMPRESSED = 200 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 500 * 1024 * 1024;

/** Locate the end-of-central-directory record, scanning back over its comment. */
function findEocd(buf: Buffer): number {
  const maxComment = 0xffff;
  const start = Math.max(0, buf.length - (maxComment + 22));
  for (let i = buf.length - 22; i >= start; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  return -1;
}

/** True for names that escape the extraction root, on either path convention. */
function isTraversalPath(name: string): boolean {
  const normalized = name.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return true; // absolute POSIX path
  if (/^[A-Za-z]:/.test(normalized)) return true; // absolute Windows path
  return normalized.split('/').includes('..');
}

function entryExt(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot === -1 ? '' : base.slice(dot).toLowerCase();
}

/**
 * Throws BadRequest when the archive is structurally unsafe. A buffer that
 * isn't parseable as a ZIP is left alone: the magic-byte check in the upload
 * route already decided it claims to be one, and refusing every archive this
 * parser doesn't understand would reject valid ZIP64/spanned files.
 */
export function scanArchive(buf: Buffer, ext: string): void {
  if (!ZIP_EXT.has(ext)) return;

  const eocd = findEocd(buf);
  if (eocd === -1) return; // not a shape we can read; size caps still applied

  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw BadRequest(`archive contains too many entries (max ${MAX_ENTRIES})`);

  let totalUncompressed = 0;
  for (let i = 0; i < count; i++) {
    // A truncated or ZIP64 central directory stops the walk rather than
    // failing the upload — see the note on unparseable archives above.
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== CEN_SIG) return;

    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const nameStart = offset + 46;
    if (nameStart + nameLen > buf.length) return;
    const name = buf.subarray(nameStart, nameStart + nameLen).toString('utf8');

    if (isTraversalPath(name)) {
      throw BadRequest(`archive entry "${name.slice(0, 80)}" escapes the extraction directory`);
    }
    const eExt = entryExt(name);
    if (BLOCKED_ENTRY_EXT.has(eExt)) {
      throw BadRequest(`archive contains a disallowed ${eExt} file ("${name.slice(0, 80)}")`);
    }
    if (uncompressedSize > MAX_ENTRY_UNCOMPRESSED) {
      throw BadRequest(`archive entry "${name.slice(0, 80)}" expands to more than 200 MB`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) {
      throw BadRequest('archive expands to more than 500 MB');
    }

    offset = nameStart + nameLen + extraLen + commentLen;
  }
}
