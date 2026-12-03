"""Cross-check of our pitch engines against librosa's pYIN (Mauch & Dixon, 2014).

Runs pYIN on the same audio and ground truth as the TypeScript benchmark, with
the same metric definitions (mir_eval / MIREX melody extraction), and writes
bench/crosscheck.md. Large disagreements are bugs to investigate, not noise.

    bench/.venv/Scripts/python.exe bench/crosscheck.py     (Windows)
    bench/.venv/bin/python bench/crosscheck.py             (macOS / Linux)

Run `pnpm --filter @intone/bench bench` first: it writes the per-fixture
results this script compares against (bench/out/results-fixtures.json).
"""

import json
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
GENERATED = ROOT / "test-audio" / "generated"
VOCADITO = ROOT / "test-audio" / "external" / "vocadito"
OUT = ROOT / "bench" / "out" / "results-fixtures.json"
REPORT = ROOT / "bench" / "crosscheck.md"

WINDOW, HOP = 2048, 512
FMIN, FMAX = 60.0, 1500.0
# Pitch families to cross-check (all variants of these generated fixtures).
GENERATED_SUBSET = ("sine-0c-", "voice-a-", "voice-i-", "vibrato-", "glide-", "scoop-", "staccato-")
DISAGREEMENT_POINTS = 5.0  # |RPA difference| above this is flagged


def read_truth(path: Path) -> np.ndarray:
    rows = []
    for line in path.read_text().splitlines():
        parts = line.replace(",", " ").split()
        try:
            rows.append((float(parts[0]), max(0.0, float(parts[1]))))
        except (ValueError, IndexError):
            continue  # header
    return np.array(rows)


def metrics(truth: np.ndarray, times: np.ndarray, pitch: np.ndarray, voiced: np.ndarray) -> dict:
    """mir_eval melody metrics.

    `pitch` is the estimator's best pitch for EVERY frame (voicing ignored, as
    mir_eval's negative-frequency convention allows); `voiced` is its voicing
    decision. Raw pitch accuracy uses the former, voicing recall and false
    alarm the latter.
    """
    hop = HOP / sr_cache["sr"]
    idx = np.rint((truth[:, 0] - times[0]) / hop).astype(int)
    inside = (idx >= 0) & (idx < len(times))
    safe = np.clip(idx, 0, len(times) - 1)
    inside &= np.abs(times[safe] - truth[:, 0]) <= hop
    est = np.where(inside, pitch[safe], np.nan)
    est_voiced = np.where(inside, voiced[safe], False)

    t_voiced = truth[:, 1] > 0
    has_pitch = t_voiced & ~np.isnan(est)
    cents = np.full(len(truth), np.nan)
    cents[has_pitch] = 1200.0 * np.log2(est[has_pitch] / truth[has_pitch, 1])
    correct = has_pitch & (np.abs(cents) <= 50)
    resid = np.abs(cents - 1200.0 * np.rint(cents / 1200.0))
    octave = has_pitch & (np.abs(cents) > 50) & (resid <= 50)
    n_v, n_u = int(t_voiced.sum()), int((~t_voiced).sum())
    return {
        "rpa": correct.sum() / n_v if n_v else float("nan"),
        "rawMedianErrorCents": float(np.nanmedian(np.abs(cents[has_pitch]))) if has_pitch.any() else float("nan"),
        "rawOctaveRate": octave.sum() / n_v if n_v else float("nan"),
        "voicingRecall": (t_voiced & est_voiced).sum() / n_v if n_v else float("nan"),
        "voicingFalseAlarm": (~t_voiced & est_voiced).sum() / n_u if n_u else float("nan"),
    }


sr_cache = {"sr": 48000}


def run_pyin(wav: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    y, sr = sf.read(wav, dtype="float32")
    if y.ndim > 1:
        y = y.mean(axis=1)
    sr_cache["sr"] = sr
    # fill_na=None keeps pYIN's best guess on unvoiced frames, for raw pitch accuracy.
    f0, voiced, _ = librosa.pyin(
        y, fmin=FMIN, fmax=FMAX, sr=sr, frame_length=WINDOW, hop_length=HOP, center=True, fill_na=None
    )
    times = librosa.times_like(f0, sr=sr, hop_length=HOP)
    return times, f0, voiced


def fmt(x: float, scale: float = 100.0, digits: int = 1) -> str:
    return "–" if x is None or np.isnan(x) else f"{x * scale:.{digits}f}"


def main() -> int:
    if not OUT.exists():
        print("Run `pnpm --filter @intone/bench bench` first (it writes bench/out/results-fixtures.json).")
        return 2
    ours = json.loads(OUT.read_text())

    jobs: list[tuple[str, Path, Path]] = []
    for wav in sorted(GENERATED.glob("*.wav")):
        if wav.stem.startswith(GENERATED_SUBSET):
            jobs.append((wav.stem, wav, wav.with_suffix(".csv")))
    if VOCADITO.exists():
        for n in range(1, 41):
            jobs.append(
                (f"vocadito_{n}", VOCADITO / "Audio" / f"vocadito_{n}.wav", VOCADITO / "Annotations" / "F0" / f"vocadito_{n}_f0.csv")
            )

    rows = []
    for name, wav, csv in jobs:
        if not wav.exists() or name not in ours:
            continue
        times, pitch, voiced = run_pyin(wav)
        py = metrics(read_truth(csv), times, pitch, voiced)
        rows.append((name, ours[name]["mpm"], ours[name]["yin"], py))
        print(f"{name}: MPM {ours[name]['mpm']['rpa'] * 100:.1f}%  pYIN {py['rpa'] * 100:.1f}%", flush=True)

    flagged = [r for r in rows if abs(r[1]["rpa"] - r[3]["rpa"]) * 100 > DISAGREEMENT_POINTS]
    lines = [
        "# Cross-check against librosa pYIN",
        "",
        "Generated by `bench/crosscheck.py`. Do not edit by hand.",
        "",
        f"pYIN (librosa {librosa.__version__}, fmin {FMIN:.0f}, fmax {FMAX:.0f}, window {WINDOW}, hop {HOP}) on the same audio and ground truth as the TypeScript benchmark, scored with the same mir_eval definitions: raw pitch accuracy and the raw median error use each estimator's pitch candidate on every frame; voicing recall and false alarm use its voicing decision. For MPM and YIN the voicing decision is the tracker's (level gate calibrated on the leading second, clarity >= 0.80); for pYIN it is the HMM's voiced flag.",
        "",
        f"Flagged: |RPA difference| > {DISAGREEMENT_POINTS:.0f} points. **{len(flagged)} of {len(rows)}** fixtures.",
        "",
        "| Fixture | RPA % MPM | YIN | pYIN | Raw median ¢ MPM | pYIN | Voicing recall % MPM | pYIN | False alarm % MPM | pYIN | |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
    ]
    for name, m, y, p in rows:
        flag = "⚠" if abs(m["rpa"] - p["rpa"]) * 100 > DISAGREEMENT_POINTS else ""
        lines.append(
            f"| {name} | {fmt(m['rpa'])} | {fmt(y['rpa'])} | {fmt(p['rpa'])} | "
            f"{fmt(m['rawMedianErrorCents'], 1, 2)} | {fmt(p['rawMedianErrorCents'], 1, 2)} | "
            f"{fmt(m['voicingRecall'])} | {fmt(p['voicingRecall'])} | "
            f"{fmt(m['voicingFalseAlarm'])} | {fmt(p['voicingFalseAlarm'])} | {flag} |"
        )

    def pooled(key: str, which: int, names: list[str]) -> float:
        vals = [r[which][key] for r in rows if r[0] in names and not np.isnan(r[which][key])]
        return float(np.mean(vals)) if vals else float("nan")

    real = [r[0] for r in rows if r[0].startswith("vocadito_")]
    if real:
        lines += [
            "",
            "## Real singing (vocadito): mean over tracks",
            "",
            "| Engine | RPA % | Raw median ¢ | Voicing recall % | False alarm % |",
            "| --- | ---: | ---: | ---: | ---: |",
        ]
        for label, which in (("MPM (tracker)", 1), ("YIN (tracker)", 2), ("pYIN (librosa)", 3)):
            lines.append(
                f"| {label} | {fmt(pooled('rpa', which, real))} | {fmt(pooled('rawMedianErrorCents', which, real), 1, 2)} | "
                f"{fmt(pooled('voicingRecall', which, real))} | {fmt(pooled('voicingFalseAlarm', which, real))} |"
            )
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"\n{len(flagged)} of {len(rows)} flagged. Wrote {REPORT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
