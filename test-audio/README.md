# Test audio

Fixtures for the accuracy benchmark (`bench/`) and the fake-microphone
end-to-end tests. Every fixture has a ground-truth CSV of `time_s,hz`
(`hz` = 0 for unvoiced frames). Built in Phase 1.

Regenerate and score everything with the commands in [bench/README.md](../bench/README.md).

| Folder | Contents | Committed? |
| --- | --- | --- |
| `generated/` | Pure sines C2–C6 with ±5/±15/±30 cent offsets; synthetic voice (glottal source through vowel formants, including notes with a dominant 2nd harmonic); vibrato, glides, scoops, staccato; each with pink noise at 30/20/10 dB SNR and simulated reverb. Produced by a deterministic script. | Script only; output is regenerated |
| `recorded/` | A few short CC0 takes recorded for this project, with hand-checked f0 | Yes (CC0) |
| `external/` | Openly licensed solo-singing datasets with f0 annotations, fetched by script | **No** (ignored by git; follow each dataset's licence) |

`recorded/` is still empty: the few CC0 takes are planned, not yet made.

## Generated fixtures

All fixtures are 48 kHz mono, 16-bit, and start with 1 s of background (a faint
-70 dBFS room tone, or the pink noise of the noisy variants) so the tracker's
noise gate can calibrate, as the app will. Every note has the same loudness
(-20 dBFS rms), so a file's SNR means the same for every note.

| Family | Content |
| --- | --- |
| `sine` | C2 to C6, every semitone, 0.4 s each; offsets of -30, -15, -5, 0, +5, +15 and +30 cents (only the 0 cent file also has noisy and reverb variants) |
| `voice` | Additive synthetic voice on /a e i o u/ (glottal tilt of -9 dB/octave, four formants), E2 to C6 in whole tones, with a slow drift of about 4 cents. Where the 2nd harmonic sits on the first formant it is louder than the fundamental, as in real singing. |
| `vibrato` | 5 to 7 Hz, +-30 to +-100 cents, depth growing over 0.25 s |
| `glide` | Portamento of 2 to 12 semitones over 0.6 s |
| `scoop` | Starts 100 to 200 cents flat and rises to the note in 120 ms |
| `staccato` | 90 ms notes with 110 ms gaps |

Variants: `clean`, `snr30`, `snr20`, `snr10` (pink noise; SNR against the
sounding samples) and `reverb` (a synthetic room, RT60 0.45 s).

`e2e-triad.wav` is made by the same script but is not part of the benchmark: 3 s
of room tone, then C4, E4 and G4 held 1.4 s each, 1.6 s apart. The
fake-microphone browser test (`pnpm e2e`) plays it once; the long lead-in
keeps the tracker's 1 s noise calibration off the first note.

## Third-party data

**vocadito** (real solo singing with f0 annotations), fetched by
`pnpm --filter @intone/bench fetch-vocadito` into `external/vocadito/`, never
committed:

Bittner, R., Pasalo, K., Bosch, J. J., Meseguer Brocal, G. and Rubinstein, D. (2021). *vocadito: A dataset of solo vocals with f0, note, and lyric annotations.* Zenodo, https://doi.org/10.5281/zenodo.5578807. Licensed CC-BY-4.0. Used here unmodified, only to score the pitch engines; it is not redistributed with this repository.
