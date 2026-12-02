# Accuracy benchmark

Built in Phase 1, before any UI. Runs each pitch engine over every fixture in
`test-audio/` and reports the standard mir_eval melody metrics:

- Raw pitch accuracy (estimate within 50 cents of ground truth)
- Median absolute error in cents
- Octave-error rate
- Voicing recall and voicing false-alarm rate
- Latency (samples from onset to first confident estimate)

CI regenerates the results table and the README shows it. A cross-check
script compares results with librosa pYIN on the same fixtures; large
disagreements are treated as bugs to investigate.

MVP pass criteria are in [docs/MASTER_PROMPT.md](../docs/MASTER_PROMPT.md),
section 11.
