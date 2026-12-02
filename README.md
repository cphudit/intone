# Intone

A private, in-browser pitch trainer for singers. No install, no account, your
voice never leaves your device.

> **Status: Phase 0 (scaffold).** The tuner is not usable yet. The design
> brief is in [docs/design-brief.md](docs/design-brief.md) and the full
> specification in [docs/MASTER_PROMPT.md](docs/MASTER_PROMPT.md).

## Quick start

Requires Node 22.12+ and pnpm 10.

```sh
pnpm install
pnpm dev       # app at http://localhost:5173
pnpm check     # lint, typecheck, tests, build, bundle-size budget
pnpm preview   # production build served with the production security headers
```

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/pitch-core` | Pure TypeScript engine: pitch detection, filters, note math, scoring. No DOM. Published to npm. |
| `app` | The Svelte 5 web app (audio pipeline, UI, features). |
| `test-audio` | Generated and recorded fixtures with ground-truth pitch. |
| `bench` | Accuracy benchmark runner and results table. |
| `docs` | Specification, architecture and design brief. |

## Licence

[MIT](LICENSE). Security reports: [SECURITY.md](SECURITY.md). Privacy:
[PRIVACY.md](PRIVACY.md).
