# Accuracy benchmark

Runs both pitch engines (MPM and YIN) through the full `PitchTracker` over every
fixture in [`test-audio/`](../test-audio/README.md) and reports mir_eval-style
melody metrics. Results are in [results.md](results.md); the comparison with
librosa's pYIN is in [crosscheck.md](crosscheck.md). The MVP pass criteria are
in [docs/MASTER_PROMPT.md](../docs/MASTER_PROMPT.md), section 11.

Needs Node 22.18 or newer (the scripts are TypeScript run directly by Node).

## Run it

```sh
pnpm install
pnpm --filter @intone/bench generate        # write ~110 fixtures to test-audio/generated/ (about 30 s)
pnpm --filter @intone/bench bench           # score them; writes results.md; exit code 1 if a criterion fails
```

`pnpm bench` at the repository root does both. Pass a name fragment to score a
subset without touching `results.md`:
`pnpm --filter @intone/bench bench voice-a`.

### Real singing (vocadito)

```sh
pnpm --filter @intone/bench fetch-vocadito  # 58.5 MB, CC-BY-4.0, MD5-checked, ignored by git
pnpm --filter @intone/bench bench           # now includes the real-singing rows
```

### Cross-check against librosa pYIN (local only)

Needs Python 3.10 or newer. Run `bench` first: the script reads
`bench/out/results-fixtures.json`.

```powershell
python -m venv bench/.venv
bench/.venv/Scripts/python.exe -m pip install -r bench/requirements.txt
bench/.venv/Scripts/python.exe bench/crosscheck.py
```

```sh
python3 -m venv bench/.venv
bench/.venv/bin/python -m pip install -r bench/requirements.txt
bench/.venv/bin/python bench/crosscheck.py
```

It takes a few minutes. Fixtures where our raw pitch accuracy differs from
pYIN's by more than 5 points are flagged; each flag is a bug to investigate.

## Metrics

Definitions follow mir_eval / MIREX melody extraction:

- **Raw pitch accuracy (RPA):** share of truly voiced frames on which the
  engine's pitch candidate is within 50 cents, whether or not the frame is
  judged voiced.
- **Octave errors:** wrong candidates that are right modulo whole octaves.
- **Voicing recall / false alarm:** the tracker's decision to show a pitch,
  against the annotated voicing.
- **Shown accuracy:** what a singer sees, the share of sung frames on which
  the app shows the right pitch. Median error and latency are of the shown pitch.

Reference and estimate are compared on the reference's time grid, each
reference time taking the nearest estimate frame (frame time = centre of the
analysis window).

## Files

| File | Role |
| --- | --- |
| `src/synth.ts`, `src/fixtures.ts`, `src/generate.ts` | Deterministic fixture generator |
| `src/metrics.ts` | Metrics (unit-tested) |
| `src/run.ts` | Runner and report |
| `src/fetch-vocadito.ts` | Dataset download with MD5 check |
| `crosscheck.py` | pYIN comparison |
