# Self-hosted fonts

Three families, all under the SIL Open Font License 1.1 (texts beside the files).
The WOFF2 files are the Latin subsets published by Fontsource (version 5.3.0 of
each package), which are built from the Google Fonts releases. They are copied
here on purpose: the app makes no request to any font host (`font-src 'self'`).

| File | Family | Notes |
| --- | --- | --- |
| `fraunces-latin-opsz-normal.woff2` | Fraunces | Variable: weight 100-900, optical size 9-144 |
| `ibm-plex-mono-latin-400-normal.woff2` | IBM Plex Mono | Static |
| `ibm-plex-sans-latin-{400,600}-normal.woff2` | IBM Plex Sans | Static |

None of the three covers the sharp and flat signs (U+266F, U+266D), so those
two glyphs come from the system font. See `docs/HANDOFF.md`.
