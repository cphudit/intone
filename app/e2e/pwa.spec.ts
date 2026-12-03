import { expect, test } from '@playwright/test';

test('has a web app manifest with installable icons', async ({ page }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = (await (await page.request.get(href!)).json()) as { name: string; display: string; start_url: string; icons: { sizes: string; purpose: string; src: string }[] };
  expect(manifest.name).toBe('Intone');
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/');
  expect(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
  expect(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok(), icon.src).toBe(true);
});

test('works with no network once it has loaded, microphone and exercises included', async ({ page, context }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20_000 });
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const keys = names.length === 1 ? await (await caches.open(names[0]!)).keys() : [];
    return { names, urls: keys.map((request) => new URL(request.url).pathname) };
  });
  expect(cached.names).toHaveLength(1);
  expect(cached.urls).toEqual(expect.arrayContaining(['/', '/index.html', '/manifest.webmanifest', '/icon-192.png']));
  expect(cached.urls.some((url) => /^\/assets\/index-.*\.js$/.test(url))).toBe(true);
  expect(cached.urls.some((url) => url.endsWith('.woff2'))).toBe(true);
  expect(cached.urls.some((url) => /capture\.worklet/.test(url))).toBe(true);
  expect(cached.urls.some((url) => /detector\.worker/.test(url))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Put on headphones/ })).toBeVisible();
  await page.getByRole('button', { name: 'Exercises' }).click();
  await expect(page.getByRole('heading', { name: 'Exercises' })).toBeVisible();
  // The pipeline's own files (worklet and worker) come from the cache too.
  await page.getByRole('button', { name: 'Tuner' }).click();
  await page.locator('footer .btn-primary').click();
  await expect(page.getByTestId('mic-chip')).toHaveText('mic on');
  await expect(page.getByTestId('note')).toContainText('C4', { timeout: 15_000 });
  expect(problems).toEqual([]);
});
