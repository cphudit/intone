# Launch plan

For the project owner. Everything here needs a decision or an account that
only you have, so none of it has been done. Work down the list in order.

## 1. Before anything is public

- [ ] Read the repository once as a stranger would, including the git history
      (the commits are authored as your `cphudit` account). Nothing private is
      known to be in it: no keys, no personal data, no recordings.
- [ ] Run the device checklist ([DEVICE_CHECKLIST.md](DEVICE_CHECKLIST.md)) on at
      least an iPhone in Safari and an Android phone in Chrome. The tests so
      far use a fake microphone in Chromium only.
- [ ] Decide on the name. "Intone" is a working name; check that
      `intone` is free where you want it (npm scope, domain, GitHub topic).

## 2. Deploy

The app is a static site and needs response headers, so GitHub Pages will not
do. Use **Cloudflare Pages** or **Netlify**; both read `app/public/_headers`.

| Setting | Value |
| --- | --- |
| Build command | `pnpm install --frozen-lockfile && pnpm build` |
| Output directory | `app/dist` |
| Node version | 22 (the repository has an `.nvmrc`) |

After deploying, check on the live URL:

1. Response headers: the CSP, `Permissions-Policy: microphone=(self)`, and
   COOP and COEP are all present (browser dev tools, Network tab, the document).
   Without COOP and COEP the app still works, through its message fallback, but
   slower to react.
2. Start the tuner and sing. The Network tab shows no requests.
3. Load once, go offline, reload: the app still opens.
Then put the URL at the top of the README ("Try it live") and in the repository's
website field.

## 3. Make the repository public

- [ ] Settings → General → Change visibility → Public.
- [ ] Settings → Code security: turn on **private vulnerability reporting**
      (`SECURITY.md` points people to it), Dependabot alerts, and secret scanning.
- [ ] Re-enable the two workflows that need a public repository:
      `gh workflow enable codeql.yml` and `gh workflow enable scorecard.yml`.
      Add the Scorecard badge to the README once it has run.
- [ ] Topics: `pitch-detection`, `singing`, `web-audio`, `vocal-training`,
      `tuner`, `pwa`, `typescript`, `svelte`.
- [ ] Social preview: upload `docs/media/social-preview.png`
      (Settings → General → Social preview).
- [ ] Open the first ten issues from [good-first-issues.md](good-first-issues.md)
      and label them `good first issue`.

## 4. Publish the pitch engine to npm

`@intone/pitch-core` is ready to publish; it needs your npm account.

```sh
pnpm --filter @intone/pitch-core build
pnpm --filter @intone/pitch-core pack     # check what is in the tarball: dist/, README, LICENSE
pnpm --filter @intone/pitch-core publish --access public
```

Use `pnpm`, not `npm`: the package points at its TypeScript source while
developing and at `dist/` once published (`publishConfig.exports`), and only
pnpm applies that. Set the version first (`0.1.0`) and tag the release on
GitHub with the changelog text.

## 5. The launch

- **Show HN**, Tuesday to Thursday morning US time. Title:
  *Show HN: I built a private, in-browser pitch trainer for singers.* Post the
  link to the live demo, and in the first comment say what is different: it
  runs entirely in the browser, with a measured accuracy table, and makes no
  network requests after loading (and there is a test that proves it). Be
  honest about the limits (the README has a "Known limits" section) and answer
  every comment.
- **Same week**, each post written for its readers, not pasted:
  - r/singing: lead with the exercises and the report, not the engineering.
  - r/WeAreTheMusicMakers: the accuracy and the no-upload privacy.
  - r/webdev: the architecture (AudioWorklet, shared-memory rings, Trusted Types).
  - A Thai singing community: a short post in Thai with the GIF and the link.
  - Product Hunt.
- **Follow-up content**: a write-up, "Why FFT tuners fail on low notes and how MPM
  fixes it", with the benchmark charts. Technical write-ups keep bringing stars
  and readers after the launch week.
- Never buy stars or use fake accounts. Ask friends who actually sing.

## 6. After launch

Triage issues weekly. Expect most early reports to be about devices (Bluetooth
headsets, iOS quirks): the bug template asks for the audio details panel for
that reason.
