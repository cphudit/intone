# Intone — master specification

> The project brief this repository is built from. `{{APP_NAME}}` in the
> original is filled in as **Intone** (working name).

## 1. Role and mission

You are a senior audio/DSP engineer and senior frontend engineer with strong product-design taste. You have shipped real-time Web Audio apps used by musicians, and you care about measured accuracy more than feature count.

Build Intone, an open-source, browser-based pitch trainer for singers. A singer opens the page, allows the microphone, and immediately sees exactly which note they are singing and how many cents sharp or flat they are, live, with no install, no account and no audio leaving the device.

Success means three things, in this order:

1. **Accurate** — the pitch readout matches a reference tuner within ±3 cents on clean sustained tones and never shows octave jumps on a normal voice.
2. **Loved** — it feels like a crafted instrument made by a person who sings, not a generated template.
3. **Trustworthy** — fully client-side, private by design, easy to audit, MIT-licensed, and a repo people want to star.

## 2. Product vision, users, principles

Primary user: an amateur-to-intermediate singer practising alone with headphones, who wants to fix intonation, extend range, and steady long notes (the things karaoke scoring machines such as DAM grade: pitch, stability, long tone, vibrato). Secondary: vocal teachers who share a link with students, and choir singers learning a part.

Principles

- **Instant**: mic to first visible pitch in under 2 seconds after the permission prompt. The home screen is the tuner; no landing page in front of it.
- **Honest**: never show a confident number when the signal is unclear. Show "—" or a faded state instead of a wrong note.
- **Local-first**: all audio analysis runs in the browser. No uploads, no analytics that record audio, no login.
- **Calm**: practice tool, not a game show. No confetti, no streak-guilt, no pop-ups.
- Works offline as an installable PWA once loaded.
- **Bilingual-ready**: English first, i18n structure from day one (Thai and Japanese as first community translations).

## 3. Feature scope

Ship in three tiers. Do not start a tier until the previous one passes its accuracy tests (section 11).

| Tier | Feature | What it must do |
| --- | --- | --- |
| MVP | Live tuner | Big note name + octave (C4 = middle C), cents needle ±50, Hz readout, clarity indicator |
| MVP | Pitch trace | Scrolling piano-roll graph of the last 10–15 s, note lanes labelled, in-tune band shaded (±10 cents default) |
| MVP | Reference tone | Play a target note or drone (sine + soft piano-like timbre), headphone reminder before it plays |
| MVP | Settings | A4 = 415–466 Hz (default 440), note naming (C D E / Do Re Mi / German H), sharps vs flats, input device picker |
| MVP | Range test | Guided low-to-high slide, saves lowest/highest stable note (held ≥ 0.5 s) |
| v1 | Exercises | Built-in drills: sustained note, 5-note scale, arpeggio, octave slide (siren), intervals; transposable to the user's range; tempo control |
| v1 | Session report | Per-note average error (cents), stability (jitter), time-in-tune %, long-tone score, vibrato rate/extent |
| v1 | History | Local progress chart over days (IndexedDB), export/import JSON |
| v1 | Record & review | Record a take locally, scrub the trace, play back with the pitch line synced |
| v1 | PWA | Installable, offline, keyboard shortcuts (Space start/stop, ↑↓ transpose, D drone) |
| Later | Song mode | Load a MIDI/MusicXML melody, sing along against the target line with a latency-compensated cursor |
| Later | Audio-file analysis | Drop in a WAV/MP3 of a dry vocal and get the same report offline |
| Later | ML engine option | Optional neural pitch model for noisy rooms (section 4) |
| Later | Teacher link | Share an exercise as a URL (state encoded in the hash, no server) |

Out of scope: accounts, cloud sync, social feeds, auto-tune effects, ads.

## 4. Pitch detection engine (the part that must be right)

Use a time-domain autocorrelation-family detector as the default engine, not FFT peak-picking. FFT bins at 48 kHz / 2048 are about 23 Hz wide, wider than a semitone at low notes, and harmonics often win the peak, giving octave errors (sen-ltd write-up).

Default engine: McLeod Pitch Method (MPM / NSDF), with YIN as a switchable second engine behind the same interface. MPM is fast, accurate on voice and returns a 0–1 clarity value you need for gating. You may use pitchy (MIT, MPM) or write your own; if you write your own, port the paper exactly and test it against pitchy's output.

Why not ML by default: on clean monophonic singing, classic pYIN and the neural CREPE score about the same (roughly 91% vs 90.5% raw pitch accuracy in one iKala comparison, arXiv 2204.01009), while CREPE costs megabytes and CPU. Offer ML later as an opt-in for noisy rooms.

Required parameters (make every one configurable, these are defaults):

| Parameter | Default | Reason |
| --- | --- | --- |
| Sample rate | Whatever the AudioContext reports (44.1 or 48 kHz) | Never force a rate; iOS may ignore it and pitch shifts |
| Analysis window | 2048 samples (~43 ms at 48 kHz) | Holds ≥ 2 periods down to ~60 Hz |
| Hop | 512 samples (~10.7 ms) | ~90 updates/s, smooth trace |
| Search range | 60–1500 Hz; voice presets Bass 60–500, Tenor 90–900, Soprano 150–1500 | Narrow range = fewer octave errors |
| Clarity gate | display ≥ 0.80, scoring ≥ 0.90 | Unclear frames show "—", never a guess |
| Level gate | Adaptive: noise floor measured for 1 s at start + 10 dB | Silence and room noise show nothing |

Accuracy techniques (all mandatory):

1. Parabolic interpolation around the chosen lag for sub-sample precision. Without it, one-sample error at A4 is about 15 cents; with it, pure sines land under 1 cent.
2. Octave-error guard: MPM key-maximum rule (first peak ≥ k · highest, k = 0.9); then reject any jump of ~±1200 cents (±100) that lasts under 60 ms.
3. Median filter of 5 frames on the raw pitch (in cents) before smoothing, to kill single-frame spikes.
4. Smooth in the log domain (cents/MIDI), never in Hz. Use a One-Euro filter (or EMA α ≈ 0.35) for the display only; scoring uses the median-filtered, unsmoothed values so smoothing never hides real wobble.
5. Note hysteresis: the big note label changes only after the pitch sits more than 60 cents into the neighbouring note for 50 ms.
6. Onsets: tag the first 80 ms of each voiced segment as the attack (scoop/slide). Show it on the trace, but report it separately from steady-state accuracy.
7. Conversions: midi = 69 + 12·log2(f / A4), cents = 100·(midi − round(midi)), using the user's A4 setting.

Engine interface (TypeScript): `estimate(frame: Float32Array, sampleRate: number) → { hz: number | null, clarity: number, rms: number }`. Pure, allocation-free in the hot path, unit-testable in Node.

Optional ML engine (Later tier): CREPE tiny (about 0.49 M parameters, ~2 MB) run with onnxruntime-web in a Web Worker, input resampled to 16 kHz, 10 ms hop, Viterbi decoding. Lazy-load only when the user turns on "Noisy room mode"; show the download size first.

## 5. Audio pipeline and cross-browser quirks

The pipeline is a straight line; keep each stage in its own module:

1. User gesture ("Start" button) creates or resumes the AudioContext. iOS Safari will not run audio without one.
2. getUserMedia with speech processing turned off: `{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }`. These default to on, are tuned for speech, and can pump the level or gate out a sustained tone. Read back `track.getSettings()` and show a warning chip if the browser ignored any of them.
3. AudioWorkletNode (not ScriptProcessorNode, not AnalyserNode polling) copies 128-sample render quanta into a ring buffer and posts a window every hop. Load the worklet from a real same-origin file, never a `blob:` URL (keeps the CSP strict, section 8).
4. Detector runs in a dedicated Web Worker (or inside the worklet if it stays under ~1 ms per hop). Use a SharedArrayBuffer ring buffer when cross-origin isolated; fall back to transferable postMessage buffers otherwise.
5. Post-processing (median, octave guard, hysteresis) then a results stream at hop rate.
6. Renderer on requestAnimationFrame, drawing to one `<canvas>` with devicePixelRatio scaling. No DOM nodes per frame.

Quirks to handle explicitly:

- **iOS Safari**: create/resume the context inside the tap handler; resume again on visibilitychange when the tab returns; expect the device to report a different sample rate after headphones connect, so re-read `audioContext.sampleRate` and rebuild the detector when it changes.
- **Bluetooth headsets** (AirPods) switch to a low-quality call profile when the mic opens (often 16 kHz or lower). Detect a low sample rate, warn "Use wired headphones or the built-in mic for best accuracy", and narrow the search range.
- **Feedback loop**: the reference tone must not be detected as the user's voice. Pause detection while a tone plays through speakers, or recommend headphones and show a headphone toggle.
- **Permissions**: handle denied, dismissed, no-device and device-in-use errors with plain human messages and a retry button. Remember the chosen input deviceId locally.
- **Latency**: measure and display total input latency (baseLatency + outputLatency); song mode later uses it to offset the target cursor.
- **Test matrix**: Firefox/Chrome/Safari latest two versions of each, desktop + Android Chrome + iOS Safari.

## 6. Scoring and feedback model

Every score is computed from steady-state frames (clarity ≥ 0.90, attack excluded) and shown with the number behind it. No black-box "87 points".

| Metric | How to compute | Shown as |
| --- | --- | --- |
| Pitch error | Mean absolute cents vs target note (exercise) or nearest note (free mode) | "14 ¢ avg" |
| Bias | Signed mean cents, per note and per register | "Tends flat above E4" |
| Time in tune | % of frames within tolerance; tolerance presets ±25 / ±15 / ±10 cents | Ring or bar |
| Stability (jitter) | Std-dev of cents inside a held note after removing vibrato (high-pass the cents curve at ~3 Hz, or subtract a fitted sinusoid) | "±6 ¢ wobble" |
| Vibrato | Periodic modulation 4.5–7.5 Hz found by autocorrelating the detrended cents over 1 s; report rate (Hz) and extent (± cents) | "5.8 Hz, ±35 ¢" |
| Long tone | Longest hold inside tolerance with jitter under threshold | Seconds |
| Range | Lowest/highest note held ≥ 0.5 s with good clarity | C3–A4 |

Skill bands (starting values, configurable and documented as approximate): average error ≤ 10 cents ≈ professional, 10–20 cents ≈ solid amateur, over 25 cents ≈ needs work.

Feedback copy: one specific, actionable sentence per session, generated from the numbers with templates, e.g. "Your long notes drift about 18 cents flat after 2 seconds; support the end of the breath." Never shame, never vague praise.

Per-note heat strip: in the report, a row of the notes sung coloured by average error, so the user sees where in their range they are weakest.

## 7. UI/UX and visual design (must not look AI-made)

Art direction: a precision studio instrument printed on manuscript paper. Think hardware tuner meets a music notebook: calm, tactile, exact. Before writing UI code, produce a one-page design brief (tokens, type, 2 screen sketches) and wait for approval.

Layout

- The app route opens straight into the tuner. The live pitch trace is the hero and fills the screen; a vertical piano-key rail on its left edge labels the note lanes.
- Big note name (e.g. E4) and a cents needle sit above the trace. Controls live in one bottom bar within thumb reach on phones.
- Portrait phone: note on top, trace below. Landscape and desktop: wide trace, side panel for exercise/settings.
- Marketing/about content lives on a separate /about page, never in front of the tool.

Visual tokens (starting point, refine in the brief)

- Light theme: paper #F3EFE6, ink #1B1A17, staff lines #D9D2C3. Dark theme: graphite #141311, chalk #ECE7DC. Follow prefers-color-scheme.
- One accent for the user's voice line, e.g. signal amber #E8590C. The in-tune band is a quiet tint, not neon.
- Type: a characterful display face for note names (e.g. Fraunces or Instrument Serif), a mono with tabular figures for numbers (e.g. JetBrains Mono or IBM Plex Mono), a neutral text face that is not Inter (e.g. IBM Plex Sans or Source Sans 3). Self-host all fonts.
- 4 px spacing grid, radius 4–6 px, 1 px hairlines, almost no shadows.

Banned AI tells (reject your own output if any appear): purple/indigo/violet gradients; gradient text; glassmorphism; neon-on-black; Inter for headings; three identical icon cards; centred hero with a pill badge; emoji as icons; rounded-2xl shadow-lg on everything; stock "Get started" CTAs; lorem ipsum or fake testimonials.

Signals of human craft to include

- Real musical vocabulary and notation options (staff view toggle, solfège naming).
- Needle motion with a critically-damped spring; trace drawn at a steady 60 fps; no bouncy entrance animations.
- Microcopy written like a singing teacher: "Slightly flat — lift the note", empty states that explain what to do next.
- A single, distinctive brand mark (e.g. a tuning-fork-plus-waveform glyph drawn as SVG), used sparingly.
- Sharp/flat shown by position, arrow shape and label, never colour alone.

First-run flow: one screen — "Put on headphones. Tap Start. Sing any comfortable note." Explain why the mic is needed and that audio never leaves the device before the browser prompt appears.

## 8. Security and privacy

The app is a static site with no backend, so the main risks are injected script (which could listen to the mic), malicious imported files, compromised npm dependencies, and third-party scripts leaking data. Design so a security reviewer can verify "no audio leaves the device" in five minutes.

HTTP headers (ship a `_headers` file; host on Cloudflare Pages or Netlify, because GitHub Pages cannot set headers):

```
Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; font-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests; require-trusted-types-for 'script'
Permissions-Policy: microphone=(self), camera=(), geolocation=(), usb=(), payment=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Cross-Origin-Resource-Policy: same-origin
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Strict-Transport-Security: max-age=63072000; includeSubDomains
```

- Add `'wasm-unsafe-eval'` to script-src only if a WASM/ONNX engine ships. Never add `blob:` or `data:` to script-src; the CSP spec treats them as equivalent to unsafe-eval/unsafe-inline.
- `microphone=(self)`, not `microphone=()`: the empty list blocks the app's own mic too (real example).
- COOP + COEP enable SharedArrayBuffer; keep a fallback path if isolation fails.

Code rules

- No innerHTML, eval, new Function, inline event handlers or inline scripts. Render text with textContent or the framework's escaping.
- Validate every import (session JSON, MIDI, MusicXML, URL-hash state) with a schema (Valibot or Zod), a size cap (e.g. 5 MB) and a try/catch that shows a friendly error.
- Stop all MediaStreamTracks when the user pauses, after 5 minutes idle, and when the tab is hidden for over 30 s. Show a clear "mic is on" indicator.

Privacy

- Zero network requests after the first load. Add an automated test that fails if the app makes any request while the mic is running.
- No analytics by default. If ever added: cookieless, self-hostable, opt-in, documented in PRIVACY.md.
- Recordings and history stay in IndexedDB; one "Delete all my data" button.

Supply chain

- Few runtime dependencies (target ≤ 5), committed lockfile, npm ci in CI, Dependabot, CodeQL, OpenSSF Scorecard badge.
- Pin GitHub Actions to commit SHAs; least-privilege `permissions:` in workflows.
- SECURITY.md with a private reporting route (GitHub private vulnerability reporting).

## 9. Performance and accessibility

Performance budgets (enforce in CI):

| Budget | Target |
| --- | --- |
| JS shipped on first load (gzip) | ≤ 80 KB, excluding optional ML engine |
| Detector cost per hop | ≤ 1 ms on a mid-range 2022 Android phone |
| Mic sound → pixel on screen | ≤ 60 ms |
| Frame rate of trace | steady 60 fps, no GC spikes (no allocations in the audio/render loop) |
| Lighthouse | Performance, Accessibility, Best Practices ≥ 95 |
| Battery | Detector and render loop fully stop when paused or hidden |

Accessibility (WCAG 2.2 AA):

- Everything works by keyboard; visible focus rings designed to fit the look.
- Text contrast ≥ 4.5:1 in both themes, including over the trace.
- Screen-reader mode: an `aria-live="polite"` region announcing note and direction at most every 1.5 s ("E4, 20 cents flat"), plus an optional audio cue (soft tick when in tune) for low-vision users.
- Respect prefers-reduced-motion (needle snaps instead of springs, trace scrolls in steps).
- Colour-blind safe: never rely on red/green alone; test with a deuteranopia simulator.

## 10. Tech stack and repo structure

Stack: TypeScript (strict) + Vite + Svelte 5 (small bundle, no virtual-DOM overhead next to a canvas). Plain CSS with custom-property tokens; no Tailwind defaults, no UI kit. Canvas 2D for the trace and needle. vite-plugin-pwa for offline. Vitest for unit tests, Playwright for end-to-end. pnpm. If you strongly prefer React or vanilla TS, say why before switching.

Structure (engine is framework-free so others can reuse it as an npm package):

```
intone/
├─ packages/
│  └─ pitch-core/        # pure TS: MPM, YIN, filters, note math, scoring. No DOM.
├─ app/
│  ├─ src/audio/         # context, getUserMedia, worklet, worker, device handling
│  ├─ src/ui/            # components, canvas renderers, tokens.css
│  ├─ src/features/      # tuner, exercises, range-test, report, history
│  ├─ src/i18n/          # en.json, th.json, ja.json
│  └─ public/            # fonts, icons, _headers, manifest
├─ test-audio/           # generated + recorded fixtures with ground-truth CSV
├─ bench/                # accuracy benchmark runner + results table
├─ docs/                 # MASTER_PROMPT.md, ARCHITECTURE.md, design-brief.md
└─ .github/              # CI, CodeQL, Dependabot, issue/PR templates
```

## 11. Testing and accuracy verification

Accuracy is a measured number in the README, not a claim. Build the benchmark before the UI.

Fixtures (in test-audio/, each with a ground-truth CSV of time → Hz):

1. Pure sines at every semitone C2–C6, plus ±5/±15/±30-cent offsets.
2. Synthetic "voice": glottal-pulse or sawtooth source through vowel formant filters (a, e, i, o, u), including notes whose 2nd harmonic is louder than the fundamental.
3. Vibrato (5–7 Hz, ±30–100 cents), glides, scoops, and staccato onsets.
4. Each of the above with pink noise at 30, 20 and 10 dB SNR, and with simulated room reverb.
5. Real solo singing with f0 annotations from an openly licensed dataset (fetch with a script, respect its licence, don't commit it), plus a few CC0 takes you record.

Metrics (use the standard mir_eval definitions): raw pitch accuracy (within 50 cents), median absolute error in cents, octave-error rate, voicing recall and false-alarm rate, latency.

Pass criteria for MVP:

| Fixture | Must hit |
| --- | --- |
| Pure sines | median error ≤ 1 cent, zero gross errors |
| Synthetic voice, clean | median error ≤ 3 cents, octave errors < 0.5% |
| 20 dB SNR | raw pitch accuracy ≥ 95% |
| Real singing | raw pitch accuracy ≥ 90%, false-alarm ≤ 5% |

Other tests

- Unit tests for note math (A4 changes, enharmonics, rounding at ±50 cents).
- Cross-check: run librosa pYIN on the same fixtures in a script and report the difference; large disagreements are bugs to investigate.
- Playwright end-to-end in Chrome with `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<fixture.wav>`, asserting the displayed note and the zero-network-requests rule.
- Manual device checklist before each release: iPhone Safari, Android Chrome, macOS Safari, Windows Chrome/Firefox, with wired headphones and with AirPods.

## 12. Open-source and GitHub launch readiness

Stars come from a repo that explains itself in five seconds and a live demo one click away. Prepare these as part of the work, not after.

README (in this order):

1. Name + one-line pitch: "A private, in-browser pitch trainer for singers. No install, no account, your voice never leaves your device."
2. A 15–30 s GIF/MP4 of someone singing with the trace following, and a big Try it live link.
3. Three short "why" bullets: accurate (link to the benchmark table), private (link to the zero-request test), free and MIT.
4. Features table, keyboard shortcuts, browser support.
5. Accuracy results table produced by bench/ (auto-updated by CI).
6. Quick start (`pnpm i && pnpm dev`), architecture diagram, how the detector works in plain words.
7. Contributing, roadmap, licence, credits (McLeod & Wyvill, pitchy, fonts).

Repo hygiene: MIT LICENSE, CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, PRIVACY.md, issue templates (bug with browser/device, feature, translation), 10+ good first issue labels (translations, new exercises, themes), semantic-versioned releases with changelog, repo topics (pitch-detection, singing, web-audio, vocal-training, tuner, pwa), social preview image, publish pitch-core to npm.

Launch plan (for the human, write it as docs/LAUNCH.md):

- Deploy the demo first and test it on five friends' phones.
- "Show HN: I built a private, in-browser pitch trainer" on a Tuesday–Thursday morning US time; answer every comment.
- Same week: r/singing, r/WeAreTheMusicMakers, r/webdev (each post tailored), a Thai singing community post, Product Hunt.
- Follow-up content: a blog post "Why FFT tuners fail on low notes and how MPM fixes it" with the benchmark charts. Technical write-ups keep bringing stars after launch.
- Never buy stars or use fake accounts; ask friends who actually use it.

## 13. Working rules and delivery plan

How you work

- Work in phases. At the end of each phase: run all tests, show the benchmark numbers, list what changed, and stop for review.
- Ask before adding any runtime dependency, any network call, or changing the stack.
- Small, reviewable commits with conventional messages. No dead code, no commented-out blocks, no TODOs without an issue.
- When unsure about DSP behaviour, write a test fixture that proves it rather than guessing.
- Explain non-obvious DSP choices in code comments with the reason and a reference.

Phases

| Phase | Deliverable | Done when |
| --- | --- | --- |
| 0 | Repo scaffold, CI, headers, design brief | CI green; brief approved |
| 1 | pitch-core (MPM + YIN + filters + note math) and bench/ | MVP pass criteria met in Node |
| 2 | Audio pipeline (worklet, worker, devices, quirks) | Fake-mic Playwright test shows correct notes |
| 3 | MVP UI: tuner, trace, reference tone, settings, range test | Works on the device checklist; Lighthouse ≥ 95 |
| 4 | v1: exercises, session report, history, recording, PWA | Scores match hand-computed values on fixtures |
| 5 | README, docs, demo GIF, launch kit | A stranger can run it and understand it in 5 minutes |
