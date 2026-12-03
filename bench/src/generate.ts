/**
 * Writes every benchmark fixture (WAV + ground-truth CSV) to
 * test-audio/generated/. Deterministic: running it twice gives identical files.
 *
 *   pnpm --filter @intone/bench generate [name-filter]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SAMPLE_RATE, allFixtures, demoFixture, e2eHoldFixture, e2eTriadFixture, renderFixture } from './fixtures.ts';
import { writeWav } from './wav.ts';

const outDir = fileURLToPath(new URL('../../test-audio/generated/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const filter = process.argv[2];
const manifest: { name: string; family: string; variant: string }[] = [];
const started = Date.now();

// The browser tests' fixtures are written like the rest but kept out of the manifest, so the benchmark never scores them.
for (const spec of [...allFixtures(), e2eTriadFixture(), e2eHoldFixture(), demoFixture()]) {
  if (filter && !spec.name.includes(filter)) continue;
  const { samples, truth } = renderFixture(spec);
  writeWav(`${outDir}${spec.name}.wav`, samples, SAMPLE_RATE);
  const csv = ['time_s,hz', ...truth.map((row) => `${row.time.toFixed(2)},${row.hz.toFixed(4)}`)].join('\n');
  writeFileSync(`${outDir}${spec.name}.csv`, `${csv}\n`);
  if (!spec.name.startsWith('e2e-') && !spec.name.startsWith('demo-')) manifest.push({ name: spec.name, family: spec.family, variant: spec.variant });
  console.log(`wrote ${spec.name} (${(samples.length / SAMPLE_RATE).toFixed(1)} s)`);
}

if (!filter) writeFileSync(`${outDir}manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${manifest.length} fixtures in ${((Date.now() - started) / 1000).toFixed(1)} s -> ${outDir}`);
