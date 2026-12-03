# Handoff: where the project stands

Last updated 2026-12-03 (Phase 3 close). This records what was discussed and decided in the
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

## Phase 1 close: what was built and the open item

Built (all committed, `pnpm check` and `pnpm bench` run clean apart from the
open item):

- `packages/pitch-core`: radix-2 FFT, MPM and YIN engines, `PitchTracker`
  (level and clarity gates, octave guard, 5-frame median, note hysteresis,
  attack tagging, One-Euro display smoothing), note naming (letter, solfege,
  German; sharps or flats). 82 unit tests, including a cross-check of our MPM
  against pitchy (agrees to under 1 cent).
- `bench`: deterministic fixture generator (sines, additive voice, vibrato,
  glides, scoops, staccato; clean, 30/20/10 dB SNR, reverb), mir_eval-style
  metrics, runner, vocadito fetch with MD5 check, librosa pYIN cross-check.
  CI has a bench job on the synthetic fixtures.
- Results: [bench/results.md](../bench/results.md) and
  [bench/crosscheck.md](../bench/crosscheck.md).

### Decisions made during Phase 1 that you may want to review

1. **`centreRms` added to the engine interface.** The spec's
   `estimate()` returns `{ hz, clarity, rms }`; it now also returns
   `centreRms`, the level of the middle quarter of the window. The level gate
   uses it. Reason: MPM clarity is normalised, so a window that only overlaps
   a note's edge still looks clear, and a whole-window level passes almost any
   overlap. Judging the centre halved clean-fixture false alarms (sines 11 to
   5 %). Easy to revert.
2. **RPA is the mir_eval definition** (engine pitch candidate on every
   truth-voiced frame, voicing ignored). A first version of the runner folded
   the voicing decision into RPA and reported 88.9 %, which understated pitch
   accuracy and was not the standard definition. Both numbers are reported:
   RPA 97.5 % and shown accuracy 89.5 %.
3. **Synthetic notes have equal loudness.** Per-file normalisation made low
   vowel notes 20 dB quieter than high ones, so "20 dB SNR" meant different
   things per note and the gate dropped the quiet ones. This was a fixture
   defect, not an engine one.
4. **Real recordings get a quiet calibration excerpt.** vocadito tracks start
   singing within a second, so the tracker's 1 s noise-floor calibration
   would learn the singing as noise (62.8 % shown accuracy). The benchmark
   gives each track about 1 s of its own annotated-unvoiced background first,
   as the app's "stay quiet for a second" start-up step would. Both
   protocols are reported.
5. **Sines, gross errors on the raw engine candidate: 45** (informational, not
   a gate). All fall in the first or last frame of notes below about 110 Hz,
   where the window holds under two periods. The tracker withholds them, so
   the shown pitch has none.

### Accepted: real-singing voicing false alarm is 7.9 % (target 5 %)

**Decision, 2026-12-03: option A.** The owner accepted 7.9 % and chose to move to
Phase 2. The target stays stated as unmet in the README; options B to D remain
open if it is revisited.

Not met, and not closed by redefining the metric. Diagnosis on vocadito
(MPM, 40 tracks, 47,344 annotated-unvoiced frames):

- 92 % of false-alarm frames are within 60 ms of annotated voicing, so this is
  not noise being mistaken for singing.
- Offset side (after a note) holds about two thirds of them: roughly 2,500 of
  3,800. Of those, 800 are 30 to 150 ms after the annotated end. That is
  voice decay and room tail, plus the annotators ending f0 before the sound
  stops. It is a labelling convention more than a detector error.
- Onset side: about 1,300, partly window smear (a 43 ms window).
- librosa pYIN, for reference, has far higher false alarm (35 %): its voicing
  is very permissive. The target is therefore strict relative to common
  practice.

Options that were on the table:

- **A. Accept 7.9 % for now** and state the target honestly as unmet in the
  README (as it is). Real-singing shown accuracy is 89.5 %.
- **B. Add a release-tail rule:** after the level falls, drop frames once it
  is below a fraction (say 6 dB) of the note's recent peak. Targets the
  offset side directly; costs a few frames at the end of notes and a new
  parameter. Needs its own validation so it does not eat soft endings.
- **C. Redefine the criterion** (for example with a 50 ms tolerance around
  voicing edges, which is common for onset evaluation). This changes the spec,
  so it needs your decision; I have not done it.
- **D. Gate on level relative to the phrase** (continuous noise-floor
  tracking) instead of a fixed 1 s calibration. This would also fix the
  early-start problem in decision 4, but it changes the spec'd gate.

### Cross-check against librosa pYIN

[bench/crosscheck.md](../bench/crosscheck.md): 75 fixtures, 4 flagged (RPA
differs by more than 5 points). Mean over the 40 vocadito tracks: MPM 97.6 %,
YIN 95.8 %, pYIN 98.0 % raw pitch accuracy.

- `sine-0c-snr10`: ours is better (98.5 against 91.5). No action.
- `vocadito_2`, `vocadito_21`, `vocadito_30`: pYIN is 6 to 7 points better.
  Investigated: nothing is broken, but there is a real weakness. On these
  singers MPM sometimes locks onto a harmonic with high clarity: 265 of 4,570
  frames one octave too high in track 2, and 135 frames a twelfth up (the 3rd
  harmonic) in track 21. The key-maximum rule at k = 0.9 picks the first
  NSDF peak within 90 % of the highest, and the tracker's octave guard only
  folds jumps shorter than 60 ms, so sustained runs get through.
- Not tuned: k (0.9 is the spec default and is configurable) was left alone,
  because vocadito is the only real-singing set and tuning on it would
  overfit. Suggested next step if you want it: sweep k and the YIN threshold on
  vocadito tracks 1 to 20 and report on 21 to 40.

## Phase 2 close: the audio pipeline

Built (all in `app/src/audio/`, one module per stage):

- `audio-session.ts`: the AudioContext (created in the tap handler),
  `getUserMedia` with speech processing off, the worklet node, the worker and
  the teardown. Pause, idle (5 min without a voiced frame) and hidden (30 s)
  all release the microphone. Detector rebuilt if `ctx.sampleRate` changes.
- `capture.worklet.ts`, `sample-ring.ts`, `frame-ring.ts`: the SharedArrayBuffer
  transport, with a transferable-chunk fallback for pages that are not
  cross-origin isolated.
- `detector.worker.ts`, `detector-loop.ts`: `PitchTracker` plus MPM or YIN in a
  worker. Frames are stamped from the sample count, not the wall clock.
- `devices.ts`, `stop-policy.ts`, `analysis-config.ts`, `trusted-url.ts`: plain
  error messages and settings read-back, the stop rules, the sample-rate rules
  (window of about 40 ms at any rate, so 2048/512 at 44.1 and 48 kHz) and the
  Trusted Types policy.
- A temporary readout (`features/audio-check`) so the pipeline can be seen
  working. The tuner UI of Phase 3 replaces it.

Tests: 41 unit tests in `app/src/audio` (rings, detector loop, stop policy,
errors, config) and a Playwright suite (`pnpm e2e`, 20 tests, Chromium only)
that runs the production build under the production headers with a fake
microphone playing `e2e-triad.wav`. It checks the notes read C4, E4 and G4, in
that order, with a median error under 5 cents, nothing shown before the first
note, no console error (so no CSP or Trusted Types violation), no ring
overrun, and that every track has ended after Pause. It runs at the device rate, 48, 44.1 and 16 kHz,
over both transports, plus the error messages, a sample-rate change, the audio
thread suspending while the tab is hidden, and the microphone released after
30 s hidden.

### Decisions in Phase 2 that you may want to review

1. **New CSP directive `trusted-types intone-scripts`** and a one-policy
   helper. Needed because Trusted Types refuses a plain URL for a Worker or
   worklet (verified by removing the policy: the pipeline failed to start).
2. **`@playwright/test`** added as a dev dependency (it is in the spec stack).
   No runtime dependency and no network call were added.
3. **Locally the e2e suite runs in the installed Edge** (`PW_CHANNEL=msedge`),
   to avoid downloading a browser. CI installs Chromium.
4. **A preview-only environment switch** (`INTONE_PREVIEW_ISOLATION=off` in
   `app/vite.config.ts`) serves the same build without COOP/COEP, so the
   fallback transport can be tested. It does not affect the production build.
5. **High sample rates.** The context follows the device, as the spec says. On
   the development machine Edge reports 384 kHz, which makes the window 16384
   samples and the detector cost 1.8 ms per hop (about 0.2 ms at 44.1 and
   48 kHz). It works, but if you would rather cap the cost, the option is to
   request a 48 kHz context and re-read the rate it really gets.

### Not verified

- **Mic sound to pixel, 60 ms budget: not measured, and probably not met at the
  spec'd settings.** At 48 kHz the centre of a 2048-sample window is 21 ms old
  when the window completes, the 5-frame median emits two hops (21 ms) later,
  and the hop grid adds up to 11 ms, the animation frame up to 17 ms and the
  device and context latency a few more. That is about 45 ms before the
  device, 60 to 80 ms with it. Changing the window or the median is your call
  (a 3-frame median saves 11 ms, a 1024 window 11 ms more, at a cost in
  accuracy); I left both as specified.

- Firefox and Safari (including iOS): no fake-microphone feed exists there, so
  the suite is Chromium-only. The worklet gets its port to the worker by
  transferring a `MessagePort`; that is the first thing to check on Safari.
- A real phone. The 1 ms detector budget is for a mid-range 2022 Android; the
  numbers here are from a desktop.
- A real Bluetooth route change. The rate-change path is tested by reporting a
  new rate on a running context, not by a real device switch.
- Feedback-loop hold: `holdDetection()` is tested at the detector level; no
  reference tone exists until Phase 3.

## Phase 3 close: the MVP tuner

Built, following [design-brief.md](design-brief.md):

- **Tuner:** big note name and octave (Fraunces-style display face), Hz, clarity
  meter (five segments, third = the 0.80 display gate), cents ruler with a
  critically damped needle, a signed readout and a one-sentence advice line with
  a pointing triangle (direction is never colour alone). The note fades to 30 %
  and clears after 1.5 s of silence; it never shows a guess.
- **Pitch trace:** 12 s piano roll on one canvas: key rail, lanes (C heavier,
  black keys dashed), the in-tune band on the note being sung, the voice line
  with the first 80 ms of each onset dotted, the "now" dot. Reduced motion scrolls
  in whole seconds and snaps the needle.
- **Reference tone** (Drone button, D key): sine plus soft harmonics, with a
  headphone reminder the first time and detection held while it plays unless
  "I'm wearing headphones" is on.
- **Settings:** A4 415 to 466, note names (C D E / Do Re Mi / German), sharps or
  flats, in-tune band (10, 15, 25 cents), theme, input device picker, audio
  details (sample rate, window, latency, transport, detector cost, overruns).
- **Range test:** `RangeFinder` in `pitch-core` (a note counts once the tracker
  has held its label, clear and past the attack, for 0.5 s); the result can be
  saved on the device.
- **Also:** first-run screen with the brief's copy, mic-on chip, an
  `aria-live` announcement of note and direction at most every 1.5 s, Space
  to start or pause, i18n structure with English strings.

Tests: 89 in `pitch-core` (7 new for the range finder), 73 in the app, and 28
Chromium browser tests (14 per transport). New browser tests: the range test
finds C4 and G4, keeps them across a reload; solfège names and A4 = 432 Hz move
the readout by the expected 32 cents; the headphone reminder and the tone
holding detection; **no request of any kind while the microphone runs and none
to another origin ever**.

The browser tests found a real bug before this was finished: a paint with no
new frame was treated as "voice stopped", so the readout and needle flickered
between the note and nothing. The controller now tracks whether the newest
frame was voiced.

### Decisions and deviations in Phase 3 to review

1. **Fonts are self-hosted** (approved by the owner on 2026-12-03). Fraunces
   (variable, weight and optical size), IBM Plex Sans 400 and 600, and IBM Plex
   Mono 400, as Latin-subset WOFF2 from Fontsource 5.3.0, about 150 KB in all,
   under the SIL OFL (licences beside the files in `app/src/assets/fonts/`).
   Vite hashes and emits them under `/assets/`, `font-src 'self'` is unchanged,
   and the two faces on the first screen are preloaded. The 600 weight, used by
   the small section labels in Settings and Range, is fetched at start-up with
   `document.fonts.load`, because the "no request after first load" test caught
   it loading when Settings opened. Plex Sans and Mono 500 were dropped: nothing
   used them. **Gap:** none of the three faces has the sharp and flat signs
   (U+266F, U+266D), so "C♯" and "D♭" take those two glyphs from the system
   font. Look at them on a real device; if they clash, draw them as small SVG
   marks.
2. **Lighthouse (13.7.0, a root dev dependency, approved) scores 100 / 100 / 100**
   for Performance, Accessibility and Best Practices, on both the mobile and
   desktop presets, against `vite preview` under the production headers (Edge,
   headless). `pnpm lighthouse` repeats it and fails below 95. **It audits the
   first-run screen only**, because the microphone is never opened; the live
   tuner view is covered by the browser tests, not by Lighthouse. The only
   findings left are informative: the stylesheet is render-blocking (about
   150 ms, mobile) and the font request chain.
3. **Settings are validated by hand** (a size cap, per-field checks, defaults),
   not with Valibot or Zod, to avoid a runtime dependency. The spec asks for a
   schema library for imports; those arrive in Phase 4 and will need one.
4. **Navigation is two tabs (Tuner, Range)**, not four: Exercises and History do
   not exist yet, and a dead tab would be worse than none.
5. **Not built:** the staff-view toggle and the optional audio cue for
   low-vision users (both in the spec as options); a landscape-specific layout
   (landscape uses the wide layout from 900 px).
6. **The drone is one sustained tone** of the chosen note; there is no separate
   one-shot target note.

### Not verified in Phase 3

- Real devices (the device checklist), Firefox and Safari, screen-reader
  behaviour (the live region is tested for existing, not for what VoiceOver or
  NVDA actually say), and a deuteranopia simulation.
- Contrast was set from the tokens in the brief; it was not re-measured on the
  rendered pages.
- Lighthouse on the live tuner view, and the sharp and flat glyphs on real devices.

### Original plan for Phase 1 (done)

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
