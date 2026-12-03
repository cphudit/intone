import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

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

export default defineConfig({
  plugins: [svelte()],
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
