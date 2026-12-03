# Contributing to Intone

Thank you. Bug reports, translations, new exercises and themes are the easiest
ways in, and [docs/good-first-issues.md](docs/good-first-issues.md) lists some.

## Set up

```sh
pnpm install
pnpm dev      # http://localhost:5173
pnpm check    # lint, typecheck, tests, build, bundle-size budget: run before a pull request
```

Node 22.12+ and pnpm 10. The browser tests (`pnpm e2e`) use Chromium with a
fake microphone; set `PW_CHANNEL=msedge` to use an installed Edge.

## Ground rules

These keep the app private and correct. They are easier to follow than to
undo, so please read them before you start.

- **The microphone is sensitive.** No `innerHTML`, `eval`, `new Function` or
  `{@html}` (ESLint refuses them). No inline scripts or styles; the CSP blocks
  them.
- **No new network calls, and no new runtime dependency, without discussing it
  in an issue first.** The app makes none after the first load, and a test
  fails if it does. The first-load JavaScript budget is 80 KB gzip, enforced in CI.
- **Validate everything that comes from outside** (imports, stored data, a
  URL): a size cap, every field checked, known fields copied, and a friendly
  error, never a crash.
- **`pitch-core` stays free of the DOM and Web Audio**, and allocation-free on
  the per-frame path.
- **Smooth and average pitch in cents, never in hertz.**
- **A change to scoring or detection needs a test with a hand-worked value,**
  and, for detection, a benchmark run (`pnpm bench`) that does not get worse.

## Pull requests

- Small and focused, with a conventional commit message
  (`feat(app): …`, `fix(pitch-core): …`, `docs: …`, `test: …`).
- No dead code, no commented-out blocks. A TODO needs an issue.
- Say what you tested and on which browser. For anything audio, "I sang into it
  on Firefox on Android" is useful information.

## Adding a translation

Every string is in [`app/src/i18n/en.json`](app/src/i18n/en.json). Copy it to
`<code>.json`, translate the values (keep `{placeholders}` exactly), and open
an issue so the language picker can be wired up. The feedback sentences are
templates filled from numbers, so they translate like any other string.

## Adding an exercise

An exercise is a list of notes or glides in
[`packages/pitch-core/src/exercise.ts`](packages/pitch-core/src/exercise.ts).
Add a pattern, a name and a one-line description in `en.json`, and a test that
checks the notes and their timing.

## Reporting security problems

Not here: see [SECURITY.md](SECURITY.md).

By contributing you agree that your work is released under the [MIT licence](LICENSE).
