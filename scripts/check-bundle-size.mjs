// Enforces the first-load JS budget from docs/MASTER_PROMPT.md section 9:
// at most 80 KB gzip of JavaScript referenced by app/dist/index.html.
// Lazy chunks (the optional ML engine, later exercises) are not counted,
// because they are not downloaded on first load.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_BYTES = 80 * 1024;
const distDir = join(import.meta.dirname, '..', 'app', 'dist');
const indexPath = join(distDir, 'index.html');

if (!existsSync(indexPath)) {
  console.error(`No build found at ${indexPath}. Run "pnpm build" first.`);
  process.exit(1);
}

const html = readFileSync(indexPath, 'utf8');
const urls = new Set();
for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) urls.add(match[1]);
for (const match of html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)) urls.add(match[1]);

let total = 0;
for (const url of urls) {
  const bytes = gzipSync(readFileSync(join(distDir, url)), { level: 9 }).length;
  total += bytes;
  console.log(`${(bytes / 1024).toFixed(1).padStart(7)} KB  ${url}`);
}

const verdict = total <= BUDGET_BYTES ? 'within' : 'OVER';
console.log(`${(total / 1024).toFixed(1).padStart(7)} KB  first-load JS (gzip), ${verdict} the ${BUDGET_BYTES / 1024} KB budget`);
if (total > BUDGET_BYTES) process.exit(1);
