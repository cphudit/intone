# Architecture

Intone is a static site with no backend. Audio flows in one direction through
small, single-purpose modules, and the pitch engine is a separate,
framework-free package.

## Audio pipeline

```
 tap "Start"            AudioWorklet               Web Worker                    main thread
 ───────────            ────────────               ──────────                    ───────────
 AudioContext   ──▶  128-sample quanta  ──▶  window 2048, hop 512  ──▶  results  ──▶  rAF renderer
 getUserMedia        into ring buffer        MPM (or YIN) estimate       at hop       one <canvas>,
 (processing off)    post every hop          median · octave guard        rate        DPR-scaled
                                             hysteresis · onsets
```

| Stage | Module (Phase) | Notes |
| --- | --- | --- |
| Context and mic | `audio-session.ts`, `devices.ts` | The AudioContext is created inside the tap handler (iOS) before anything is awaited. `echoCancellation`, `noiseSuppression`, `autoGainControl` off; `getSettings()` read back and a warning shown if the browser kept any on. Plain-language errors for denied, dismissed, no device and device in use, with a retry; the chosen `deviceId` is remembered in `localStorage` only. |
| Capture | `capture.worklet.ts` | Loaded from a same-origin file, never `blob:`. Copies each 128-sample render quantum into a ring and posts one tick (or one hop-sized chunk) per hop. Routed through a zero-gain node so engines that skip unconnected nodes still run it, without feeding the mic to the speakers. |
| Transport | `sample-ring.ts`, `frame-ring.ts` | With cross-origin isolation (COOP + COEP) audio and results move through SharedArrayBuffer rings, so no message carries audio. Otherwise the worklet transfers hop-sized chunks (reused, so the steady state does not allocate) and the worker posts one result record per frame. Both paths are tested in a browser. |
| Detection | `packages/pitch-core` (1), hosted by `detector.worker.ts` and `detector-loop.ts` (2) | `estimate(frame, sampleRate) → { hz, clarity, rms, centreRms }`. Pure, allocation-free in the hot path, tested in Node. `centreRms` (level of the middle quarter of the window) extends the spec's interface; the tracker's level gate uses it so the gate does not open up to half a window early or late at note edges. |
| Post-processing | `packages/pitch-core` (1) | 5-frame median in cents, octave-jump guard, note hysteresis, attack tagging. Display smoothing (One-Euro) only for the screen; scoring uses unsmoothed values. |
| Rendering | `features/tuner/` (3) | One requestAnimationFrame loop in `controller.svelte.ts` drains the frame ring into a fixed-size history (`history.ts`) and draws it with `trace-renderer.ts` on one canvas scaled for the device pixel ratio: no DOM nodes per frame, label strings cached, nothing allocated while drawing. The needle is a critically damped spring (`spring.ts`). The loop runs only while the microphone is open, and the browser stops it in a hidden tab. |
| Screens | `features/` (3) | Tuner, range test and settings are Svelte components that only read the controller. Settings and the saved range live in `localStorage`, validated on read (`settings-schema.ts`, `range-store.ts`: a size cap, per-field checks, a fallback to defaults, never a throw). Every user-facing string is in `app/src/i18n/en.json`; other languages add a file of the same keys. |
| Reference tone | `features/tuner/tone.ts` | A sine with three soft harmonics, in an AudioContext of its own. While it plays and the singer has not said they wear headphones, the controller holds detection so the tone is not heard as a voice. |

## Packages

- **`@intone/pitch-core`** has no DOM or Web Audio dependency, so it runs in a
  worklet, a worker, Node (for the benchmark) or any other app. Inside the
  workspace it is consumed as TypeScript source; `pnpm build` emits ESM and
  type declarations to `dist/` for npm.
- **`app`** is Svelte 5 + Vite. Svelte compiles away, so the runtime cost next
  to a canvas is small (first-load JS budget: 80 KB gzip, enforced by
  `pnpm size`).

## Security

The threat that matters most is foreign script running in a page that holds
a live microphone. The defences are layered so a reviewer can check
"no audio leaves the device" in five minutes.

**Headers** (`app/public/_headers`, also applied by `vite preview`):

| Header | Why |
| --- | --- |
| `script-src 'self'` | No inline or third-party script. `blob:` and `data:` are never added: CSP treats them like `unsafe-eval`/`unsafe-inline`. `'wasm-unsafe-eval'` is added only if a WASM/ONNX engine ships. |
| `trusted-types intone-scripts` | Only our own policy may be created; see above. |
| `connect-src 'self'` | The page cannot send anything to another server, even if script were injected. |
| `require-trusted-types-for 'script'` | String-to-HTML sinks (`innerHTML` etc.) throw. Svelte is compiled with `fragments: 'tree'` so it never uses them (`app/svelte.config.js`). |
| `Permissions-Policy: microphone=(self)` | Our own origin may use the mic; frames and everything else may not. `microphone=()` would block us too. |
| COOP `same-origin` + COEP `require-corp` | Cross-origin isolation, required for SharedArrayBuffer. |
| `frame-ancestors 'none'` | Nobody can frame the tuner to clickjack the permission prompt. |

GitHub Pages cannot set these headers, so the supported hosts are
Cloudflare Pages and Netlify.

**Loading the pipeline under Trusted Types.** `new Worker(url)` and
`audioWorklet.addModule(url)` are script-URL sinks, so with
`require-trusted-types-for 'script'` a plain string is refused (checked: the
pipeline fails to start without the policy). `app/src/audio/trusted-url.ts`
creates one policy, `intone-scripts`, that accepts only same-origin URLs, and
the CSP adds `trusted-types intone-scripts` so injected script cannot create a
more permissive policy of its own.

**Microphone lifetime.** The microphone, the AudioContext and the worker are
released when the user pauses, after 5 minutes without a voiced frame, and
when the tab has been hidden for 30 seconds (`stop-policy.ts`; one 1 Hz timer
that exists only while the microphone is open). A released microphone needs a
tap to start again. The AudioContext is suspended the moment the tab is hidden,
so the worklet and the detector stop at once, and resumed when it returns.
The audio ring holds 8 windows (at least 16384 samples), so it scales with the
sample rate; its reader skips ahead and counts an overrun if it is ever lapped.

**What is stored, and where.** Settings, the last exercise choice and the saved
range are a few hundred bytes of `localStorage` under `intone.*`. Finished
sessions (numbers only) and recordings (audio and pitch line) are in one
IndexedDB database, `intone`. Nothing is written until the singer finishes an
exercise or presses Record. "Delete all my data" deletes the database and every
`intone.*` key. An imported history file is checked before anything is kept: a
5 MB cap, every field validated, only known fields copied, and a damaged file is
refused whole (`features/history/session-record.ts`).

**Offline.** `app/sw/sw.js` is a service worker the build fills in with the
list of every built file. It stores them in one cache and answers every
same-origin GET from it; it never caches anything it fetched itself and never
touches another origin. A new version waits until every tab on the old one is
closed, so a running session is never swapped. It is registered through the
`intone-scripts` Trusted Types policy (`register()` takes a script URL).

**Code rules**, enforced by ESLint (`eslint.config.js`): no `innerHTML`,
`outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`
or `{@html}`. No inline event handlers or inline scripts (CSP blocks them
anyway).

**Imports** (session JSON, MIDI, MusicXML, URL-hash state) are validated with
a schema, capped at 5 MB, and parsed inside try/catch with a friendly error.

**Microphone lifetime**: tracks stop on pause, after 5 minutes idle, and when
the tab is hidden for more than 30 seconds. A "mic is on" indicator is
visible whenever a track is live.

**Supply chain**: few runtime dependencies (target 5 or fewer, currently
`svelte` and our own `pitch-core`), committed lockfile, `--frozen-lockfile`
in CI, Dependabot, CodeQL, OpenSSF Scorecard, and GitHub Actions pinned to
commit SHAs with least-privilege `permissions`.
