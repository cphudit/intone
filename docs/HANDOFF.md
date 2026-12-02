# Handoff: where the project stands

Last updated 2026-12-03. This records what was discussed and decided in the
build chat so far, so work can resume in any session.

> [!CAUTION]
> **Always reply in English.** The project owner may write in Thai; every
> answer must still be in English.

## Timeline of the conversation

1. **Brief.** The owner provided the full specification, now kept as
   [MASTER_PROMPT.md](MASTER_PROMPT.md), and asked for Phase 0 to start.
2. **Phase 0, delivered.**
   - pnpm workspace: `packages/pitch-core` (pure TypeScript) and `app`
     (Vite 8 + Svelte 5).
   - Production security headers in `app/public/_headers`, applied by
     `vite preview` too. Verified in a browser: CSP and Permissions-Policy
     active, cross-origin isolated (SharedArrayBuffer available), and
     Trusted Types blocks `innerHTML`.
   - Svelte compiled with `fragments: 'tree'` so it works under
     `require-trusted-types-for 'script'`.
   - ESLint rules banning HTML sinks, `eval`, `new Function` and `{@html}`.
   - CI, CodeQL, OpenSSF Scorecard and Dependabot, with every action pinned
     to a commit SHA.
   - Note math in `pitch-core` with 8 passing tests.
   - First-load JS is 13.3 KB gzip (budget 80 KB).
   - Design brief with tokens, type and two screen sketches.
3. **Brief approved.** The owner answered "Approve, start Phase 1". That
   approved:
   - Light-theme voice amber `#D9500B` instead of `#E8590C`. The original
     was only 2.73:1 against the in-tune band, below WCAG's 3:1.
   - Type: Fraunces, IBM Plex Mono and IBM Plex Sans.
   - Desktop top tabs (Tuner · Exercises · Range · History), with a "More"
     sheet on phones.
   - The working name **Intone**.
4. **Phase 1 started**, with these approvals given:
   - **Yes:** download the vocadito dataset (58.5 MB, CC-BY-4.0, Spotify
     and IRCAM, [Zenodo record 5578807](https://zenodo.org/records/5578807),
     md5 `dea40fd18f14d899643c4ba221b33a46`) into `test-audio/external/`,
     which git ignores.
   - **Yes:** a project-local Python virtualenv at `bench/.venv` with
     librosa, numpy and soundfile for the pYIN cross-check. It is installed
     on the dev machine and ignored by git.
   - `pitchy@4.1.0` (MIT) is added as a **dev dependency only**, to check our
     own MPM against it. It does not ship in the app.
5. **Paused.** The owner went to sleep, asked for everything to be pushed to
   a new GitHub repository, and set the English-only reply rule.

## Decisions and their reasons

| Decision | Reason |
| --- | --- |
| TypeScript pinned to `~6.0` | TS 7 exists, but `svelte-check` and `typescript-eslint` only support TS 6 or lower. |
| pnpm 10, installed globally with npm | Node 26 no longer ships corepack. |
| Hosting on Cloudflare Pages (or Netlify) | GitHub Pages cannot set the security headers. |
| `vite preview` reads `_headers` | So CSP violations appear locally before deploy. `upgrade-insecure-requests` and HSTS are dropped only for local http. |
| Source maps shipped | Anyone can audit the deployed code against the repository. |

## Next steps (Phase 1: pitch-core and bench)

The plan for Phase 1, in order:

1. **Engines.**
   - Radix-2 FFT with preallocated buffers.
   - MPM (NSDF via FFT autocorrelation; the key-maximum rule with k = 0.9;
     parabolic interpolation of both lag and clarity).
   - YIN (CMND with an absolute threshold, parabolic interpolation).
   - Both behind `estimate(frame, sampleRate) → { hz, clarity, rms }`,
     reusing one result object so the hot path allocates nothing.
2. **Tracker.**
   - Adaptive level gate: noise floor over the first 1 s + 10 dB, with an
     absolute minimum.
   - Clarity gates: 0.80 for display, 0.90 for scoring.
   - Octave guard: a ±1200 ¢ jump lasting under 60 ms is folded back.
   - Centred 5-frame median, emitted with a 2-hop delay and stamped with the
     centre frame's time.
   - Note hysteresis: switch only after more than 60 ¢ off the current note
     for 50 ms.
   - The first 80 ms of each voiced segment is tagged as attack.
   - One-Euro smoothing in cents, for display only.
3. **Note naming.** C D E / Do Re Mi / German H, sharps or flats, and
   enharmonic tests.
4. **Fixtures**, made by a deterministic script:
   - Sines C2–C6 with ±5/±15/±30 ¢ offsets.
   - Synthetic voice: glottal source through vowel formants, including a
     dominant 2nd harmonic.
   - Vibrato, glides, scoops and staccato.
   - Pink noise at 30/20/10 dB SNR, plus reverb.
   - Each fixture gets 1 s of leading background so the noise gate can
     calibrate, as it will in the app.
5. **Bench runner.**
   - mir_eval metrics: raw pitch accuracy, median absolute cents error,
     octave-error rate, voicing recall and false-alarm rate, latency.
   - Writes `bench/results.md` and fails on the MVP pass criteria.
6. **Cross-checks.**
   - Our MPM against pitchy, in a unit test.
   - librosa pYIN on the generated WAVs, via a Python script in `bench/`.
   - vocadito fetched with an MD5 check, for the real-singing criteria.
7. **CI and docs.** Add a bench job to CI, report the numbers, then stop for
   review.

Phase 1 is done when the MVP pass criteria in MASTER_PROMPT section 11 are
met in Node.
