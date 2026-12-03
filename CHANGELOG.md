# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows
[semantic versioning](https://semver.org/).

## [Unreleased]

First public release, to be tagged `0.1.0`.

### Added

- Pitch engine: McLeod Pitch Method and YIN, a tracker (level gate, octave guard,
  median, note hysteresis, One-Euro smoothing in cents), note and cents math,
  and a range finder. Published as `@intone/pitch-core`.
- Accuracy benchmark with synthetic and real-singing fixtures, a librosa pYIN
  cross-check, and CI that fails when a criterion is missed.
- Audio pipeline: AudioWorklet capture, shared-memory rings with a message
  fallback, a detector worker, device handling, and a microphone that stops on
  pause, after 5 minutes idle, and when the tab is hidden for 30 seconds.
- Tuner: note name and octave, cents needle, Hz, clarity meter, a 12-second
  pitch trace, a reference tone, a range test, and settings (A4, note names,
  accidentals, tolerance, theme, input device).
- Exercises (sustained note, five-note scale, arpeggio, siren, intervals) with
  transposition and tempo, a scored session report with feedback, and history
  with JSON export and import.
- Recording and review of takes, with the pitch line played back in step.
- Installable and offline (web app manifest and a small service worker).
- Strict Content-Security-Policy with Trusted Types; zero network requests after
  the first load, enforced by a browser test.
