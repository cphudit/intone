/**
 * Fetches the vocadito dataset (Bittner et al., 2021; Zenodo record 5578807,
 * CC-BY-4.0) into test-audio/external/vocadito/. The archive is checked against
 * its published MD5 before anything is extracted, and entry paths are
 * validated so a hostile archive cannot write outside the target folder.
 * Nothing here is committed: test-audio/external/ is git-ignored.
 *
 *   pnpm --filter @intone/bench fetch-vocadito
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const URL_ZIP = 'https://zenodo.org/api/records/5578807/files/vocadito.zip/content';
const MD5 = 'dea40fd18f14d899643c4ba221b33a46';
const target = resolve(fileURLToPath(new URL('../../test-audio/external/vocadito/', import.meta.url)));

if (existsSync(resolve(target, 'Audio'))) {
  console.log(`Already present: ${target}`);
  process.exit(0);
}

console.log('Downloading vocadito.zip (58.5 MB) from zenodo.org ...');
// Zenodo answers 403 to Node's default user agent; a generic client name is enough.
const response = await fetch(URL_ZIP, { headers: { 'User-Agent': 'intone-bench/0.0 (dataset fetch script)' } });
if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
const archive = Buffer.from(await response.arrayBuffer());
const md5 = createHash('md5').update(archive).digest('hex');
if (md5 !== MD5) throw new Error(`MD5 mismatch: expected ${MD5}, got ${md5}. Nothing was extracted.`);
console.log('MD5 verified.');

/** Minimal ZIP reader: stored and deflate entries, no ZIP64, no encryption. */
function entries(zip: Buffer): { name: string; data: () => Buffer }[] {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a ZIP file (no end-of-central-directory record)');
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  const list = [];
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error('Corrupt central directory');
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localHeader = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    list.push({
      name,
      data: () => {
        const start = localHeader + 30 + zip.readUInt16LE(localHeader + 26) + zip.readUInt16LE(localHeader + 28);
        const body = zip.subarray(start, start + compressedSize);
        if (method === 0) return Buffer.from(body);
        if (method === 8) return inflateRawSync(body);
        throw new Error(`Unsupported ZIP method ${method} for ${name}`);
      },
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return list;
}

mkdirSync(target, { recursive: true });
let written = 0;
for (const entry of entries(archive)) {
  if (entry.name.endsWith('/') || entry.name.startsWith('__MACOSX/')) continue;
  // Drop a single top-level "vocadito/" folder if the archive has one.
  const relative = entry.name.replace(/^vocadito\//, '');
  const destination = resolve(target, relative);
  if (!destination.startsWith(target + sep)) throw new Error(`Refusing unsafe path in archive: ${entry.name}`);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, entry.data());
  written++;
}
if (!existsSync(resolve(target, 'Audio'))) {
  rmSync(target, { recursive: true, force: true });
  throw new Error('Unexpected archive layout (no Audio/ folder); extraction was rolled back.');
}
console.log(`Extracted ${written} files to ${target}`);
console.log('Licence: CC-BY-4.0. Bittner et al., 2021, https://doi.org/10.5281/zenodo.5578807. Not committed to git.');
