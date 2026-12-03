# @intone/pitch-core

Pitch detection for the singing voice in pure TypeScript: the McLeod Pitch
Method (MPM) and YIN, a tracker that turns raw estimates into a stable note,
note and cents math, and a scorer for sung exercises. No DOM, no Web Audio, no
dependencies, and nothing allocates on the per-frame path.

Part of [Intone](https://github.com/cphudit/intone), a private in-browser pitch
trainer. MIT licensed.

```ts
import { MpmEngine, PitchTracker, noteName } from '@intone/pitch-core';

const sampleRate = 48000;
const engine = new MpmEngine({ windowSize: 2048 });
const tracker = new PitchTracker({ sampleRate, hopSize: 512 });

// For each hop, give the engine the latest 2048 samples (a Float32Array) ...
const estimate = engine.estimate(window, sampleRate);
// ... and the tracker the estimate and the time of the window's centre.
const frame = tracker.push(estimate, timeSeconds); // null for the first two hops

if (frame?.voiced) {
  console.log(noteName(frame.note!), frame.cents!.toFixed(0), 'cents');
}
```

`estimate` and `push` return objects that are reused on the next call; copy
what you need to keep. The tracker's output lags by two hops, because it takes
a median over five frames.

Scoring a sung exercise:

```ts
import { buildExercise, feedbackFor, scoreExercise } from '@intone/pitch-core';

const plan = buildExercise('scale', { rootMidi: 60, bpm: 72 });
const score = scoreExercise(frames, plan, { tolerance: 15, startTime, hopSeconds });
// score.meanAbsCents, .biasCents, .timeInTune, .jitterCents, .vibrato, .heat, ...
const feedback = feedbackFor(score); // a code and numbers; wording is up to you
```

Every definition (what counts as steady, how vibrato is taken out, what drift
means) is in the header of [`scoring.ts`](src/scoring.ts), and the tests use
values worked out by hand. Accuracy numbers are in the
[benchmark](../../bench/results.md).
