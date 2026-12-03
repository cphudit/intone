# Working notes for Claude

> [!CAUTION]
> **MOST IMPORTANT RULE: always reply in English.** The project owner often
> writes in Thai. Every reply, question, recap, commit message and document
> must still be in English. Never answer in Thai.

## Project

Intone is a private, in-browser pitch trainer for singers.

- Specification: [docs/MASTER_PROMPT.md](docs/MASTER_PROMPT.md). Follow its
  working rules in section 13.
- Current status and next steps: [docs/HANDOFF.md](docs/HANDOFF.md).
- Architecture and security model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Design brief (approved): [docs/design-brief.md](docs/design-brief.md).

## Commands

```sh
pnpm install
pnpm check     # lint, typecheck, tests, build, bundle-size budget
pnpm dev       # http://localhost:5173
pnpm preview   # production build under the production security headers
pnpm bench     # regenerate fixtures and score the engines (bench/results.md)
pnpm lighthouse  # after a build: Lighthouse mobile and desktop, fails below 95 (CHROME_PATH for Edge)
pnpm e2e       # fake-microphone browser test (Chromium; PW_CHANNEL=msedge uses installed Edge)
```

## Rules that are easy to forget

- Work in phases and stop for review at the end of each phase.
- Ask before adding a runtime dependency, adding an app network call, or
  changing the stack.
- No `innerHTML`, `eval`, `new Function` or `{@html}` (ESLint enforces this).
- `pitch-core` must stay free of DOM and Web Audio, and allocation-free in
  the hot path.
- Smooth and average pitch in cents, never in Hz.
