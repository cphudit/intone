# Test audio

Fixtures for the accuracy benchmark (`bench/`) and the fake-microphone
end-to-end tests. Every fixture has a ground-truth CSV of `time_s,hz`
(`hz` = 0 for unvoiced frames). Built in Phase 1.

| Folder | Contents | Committed? |
| --- | --- | --- |
| `generated/` | Pure sines C2–C6 with ±5/±15/±30 cent offsets; synthetic voice (glottal source through vowel formants, including notes with a dominant 2nd harmonic); vibrato, glides, scoops, staccato; each with pink noise at 30/20/10 dB SNR and simulated reverb. Produced by a deterministic script. | Script only; output is regenerated |
| `recorded/` | A few short CC0 takes recorded for this project, with hand-checked f0 | Yes (CC0) |
| `external/` | Openly licensed solo-singing datasets with f0 annotations, fetched by script | **No** (ignored by git; follow each dataset's licence) |
