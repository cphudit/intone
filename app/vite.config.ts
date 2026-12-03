import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/**
 * Reads the `/*` block of public/_headers (the file Cloudflare Pages and
 * Netlify serve in production) so `vite preview` sends the same CSP,
 * Permissions-Policy and isolation headers. A CSP violation then shows up
 * locally, not after deploy.
 */
function productionHeaders(): Record<string, string> {
  const lines = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n/);
  const headers: Record<string, string> = {};
  let inRootBlock = false;
  for (const line of lines) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inRootBlock = line.trim() === '/*';
      continue;
    }
    if (!inRootBlock) continue;
    const colon = line.indexOf(':');
    headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return headers;
}

function previewHeaders(): Record<string, string> {
  const headers = productionHeaders();
  // The preview server is plain http://localhost: an HTTPS upgrade would
  // break every same-origin request, and HSTS is ignored over HTTP anyway.
  const csp = headers['Content-Security-Policy'];
  if (csp) {
    headers['Content-Security-Policy'] = csp.replace(/\s*upgrade-insecure-requests;?/, '');
  }
  delete headers['Strict-Transport-Security'];
  // The browser tests also run the build without cross-origin isolation, to
  // exercise the postMessage transport that pages without it fall back to.
  if (process.env['INTONE_PREVIEW_ISOLATION'] === 'off') {
    delete headers['Cross-Origin-Opener-Policy'];
    delete headers['Cross-Origin-Embedder-Policy'];
  }
  return headers;
}

/**
 * Writes dist/sw.js from app/sw/sw.js: the list of every file the build
 * produced (so the app can run offline) and a version that changes whenever
 * any of them does. Source maps and the hosting files are left out.
 */
function serviceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'intone-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string): void => {
        for (const name of readdirSync(dir)) {
          const path = join(dir, name);
          if (statSync(path).isDirectory()) walk(path);
          else files.push(path);
        }
      };
      walk(outDir);
      const urls = files
        .map((path) => `/${relative(outDir, path).split(sep).join('/')}`)
        .filter((url) => !url.endsWith('.map') && url !== '/sw.js' && url !== '/_headers')
        .sort();
      const hash = createHash('sha256');
      for (const url of urls) hash.update(url).update(readFileSync(join(outDir, url)));
      const source = readFileSync(new URL('./sw/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__PRECACHE__', JSON.stringify(['/', ...urls], null, 2));
      writeFileSync(join(outDir, 'sw.js'), source);
    },
  };
}

export default defineConfig({
  plugins: [svelte(), serviceWorker()],
  build: {
    target: 'es2022',
    // Every browser that has AudioWorklet supports modulepreload natively.
    modulePreload: { polyfill: false },
    // Ship source maps so anyone can audit the deployed code against the repo.
    sourcemap: true,
  },
  worker: { format: 'es' },
  server: {
    // Dev keeps cross-origin isolation (SharedArrayBuffer) but not the CSP:
    // Vite's HMR client needs inline styles and a websocket.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: previewHeaders(),
  },
});
