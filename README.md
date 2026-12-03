# Intone

A private, in-browser pitch trainer for singers. No install, no account, your
voice never leaves your device.

> **Status: Phase 3 built, awaiting review.** The pitch engine, its accuracy
> benchmark, the audio pipeline and the MVP tuner (live note and needle, pitch
> trace, reference tone, settings, range test) are built and tested in a browser
> with a fake microphone. Lighthouse scores 100 on the first screen. Not yet checked on real devices.
> The design brief is in [docs/design-brief.md](docs/design-brief.md) and the
> full specification in [docs/MASTER_PROMPT.md](docs/MASTER_PROMPT.md).

## Accuracy

Measured, not claimed. MPM (the default engine) through the full tracker,
48 kHz, window 2048, hop 512. Full tables, YIN, noise, reverb and latency are in
[bench/results.md](bench/results.md); the comparison with librosa pYIN is in
[bench/crosscheck.md](bench/crosscheck.md).

| MVP criterion | Target | Measured | |
| --- | --- | ---: | --- |
| Pure sines: median error | ≤ 1 ¢ | 0.01 ¢ | pass |
| Pure sines: gross errors on the shown pitch | 0 | 0 | pass |
| Synthetic voice, clean: median error | ≤ 3 ¢ | 0.39 ¢ | pass |
| Synthetic voice, clean: octave errors | < 0.5 % | 0.00 % | pass |
| Synthetic voice, 20 dB SNR: raw pitch accuracy | ≥ 95 % | 100.0 % | pass |
| Real singing (vocadito): raw pitch accuracy | ≥ 90 % | 97.5 % | pass |
| Real singing (vocadito): voicing false alarm | ≤ 5 % | 7.9 % | **not met** |

Two things to know about the real-singing numbers:

- The false-alarm target is **not met** (7.9 %). Most of the excess is within a
  few tens of milliseconds after a note ends, where the annotators stop
  marking pitch before the voice does. The analysis and options are in
  [docs/HANDOFF.md](docs/HANDOFF.md); the owner accepted it for now.
- Raw pitch accuracy follows mir_eval and ignores the voicing decision. What a
  singer actually sees, the share of sung frames on which the app shows the
  right pitch, is **89.5 %** because the noise gate withholds some quiet
  frames.

## Quick start

Requires Node 22.12+ and pnpm 10 (22.18+ to run the benchmark).

```sh
pnpm install
pnpm dev       # app at http://localhost:5173
pnpm check     # lint, typecheck, tests, build, bundle-size budget
pnpm bench     # generate the benchmark fixtures and score both engines (about 2 min)
pnpm preview   # production build served with the production security headers
pnpm lighthouse  # after a build: Lighthouse on mobile and desktop, fails below 95
```

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/pitch-core` | Pure TypeScript engine: pitch detection, filters, note math, scoring. No DOM. Published to npm. |
| `app` | The Svelte 5 web app (audio pipeline, UI, features). |
| `test-audio` | Generated and recorded fixtures with ground-truth pitch. |
| `bench` | Fixture generator, accuracy benchmark and results ([how to run](bench/README.md)). |
| `docs` | Specification, architecture and design brief. |

## Licence

[MIT](LICENSE). Security reports: [SECURITY.md](SECURITY.md). Privacy:
[PRIVACY.md](PRIVACY.md).

Fonts: Fraunces, IBM Plex Sans and IBM Plex Mono, self-hosted under the SIL Open
Font License 1.1 (texts in [app/src/assets/fonts](app/src/assets/fonts)).
