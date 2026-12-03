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
| Context and mic | `app/src/audio/` (2) | Created inside the tap handler (iOS). `echoCancellation`, `noiseSuppression`, `autoGainControl` off; `getSettings()` read back and a warning chip shown if ignored. |
| Capture | AudioWorklet (2) | Loaded from a same-origin file, never `blob:`. Copies render quanta into a ring buffer. |
| Transport | SharedArrayBuffer ring (2) | Needs cross-origin isolation (COOP + COEP). Falls back to transferable `postMessage` buffers. |
| Detection | `packages/pitch-core` (1) | `estimate(frame, sampleRate) → { hz, clarity, rms, centreRms }`. Pure, allocation-free in the hot path, tested in Node. `centreRms` (level of the middle quarter of the window) extends the spec's interface; the tracker's level gate uses it so the gate does not open up to half a window early or late at note edges. |
| Post-processing | `packages/pitch-core` (1) | 5-frame median in cents, octave-jump guard, note hysteresis, attack tagging. Display smoothing (One-Euro) only for the screen; scoring uses unsmoothed values. |
| Rendering | `app/src/ui/` (3) | requestAnimationFrame, one canvas, no per-frame DOM nodes or allocations. Stops fully when paused or hidden. |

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
| `connect-src 'self'` | The page cannot send anything to another server, even if script were injected. |
| `require-trusted-types-for 'script'` | String-to-HTML sinks (`innerHTML` etc.) throw. Svelte is compiled with `fragments: 'tree'` so it never uses them (`app/svelte.config.js`). |
| `Permissions-Policy: microphone=(self)` | Our own origin may use the mic; frames and everything else may not. `microphone=()` would block us too. |
| COOP `same-origin` + COEP `require-corp` | Cross-origin isolation, required for SharedArrayBuffer. |
| `frame-ancestors 'none'` | Nobody can frame the tuner to clickjack the permission prompt. |

GitHub Pages cannot set these headers, so the supported hosts are
Cloudflare Pages and Netlify.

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
