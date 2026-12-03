# Design brief

**Status: approved 2026-12-03** ("Approve, start Phase 1"). The tuner UI follows this brief; deviations are listed in docs/HANDOFF.md.

## Idea

*A precision instrument printed on manuscript paper.* The screen is a page
from a singer's notebook: warm paper, iron-gall ink, hairline staff lines.
On top of it sits one live element, the singer's own pitch line, drawn in a
single signal amber. Everything else stays quiet so that line is the only
thing that moves and the only thing in colour.

Three rules follow from that:

1. **One colour means "you".** Amber is only ever the voice (the line, the
   live dot, the mic-on light). The UI chrome is ink on paper.
2. **Numbers are instruments, not decoration.** Every figure is mono and
   tabular, so digits don't jitter as they change, and it always has its unit.
3. **Direction is never colour alone.** Flat or sharp is shown by needle
   position, a pointing triangle and words ("Slightly flat — lift the note").

## Sketches

Phone, portrait, light theme · Desktop, dark theme, settings panel open

<p>
  <img src="design/sketch-phone-light.svg" alt="Phone tuner sketch: big E4 note name, Hz and clarity at top right, a cents ruler with the needle 12 cents flat, the advice 'Slightly flat — lift the note', a piano-roll trace with a vertical key rail and the amber pitch line, and a bottom bar with Drone, Pause and Settings." width="300">
  <img src="design/sketch-desktop-dark.svg" alt="Desktop tuner sketch in dark theme: note, cents ruler and readouts across the top, a wide 15-second trace with key rail, a bottom bar with Drone, Range test, Pause and shortcut hints, and a right panel with reference tone and tuning settings." width="560">
</p>

The sketches are generated with the real tokens. They load the fonts from
Google Fonts only so they preview properly; the app self-hosts every font.

**Reading the trace.** Note lanes run horizontally, with C lines slightly
heavier, like the middle line of a staff. Black-key lanes are dashed. The
quiet sage band is the ±10 ¢ in-tune zone of the note you are singing. Each
onset's first 80 ms (the attack or scoop) is drawn with a dotted overlay:
visible, but scored separately. The newest point is a dot with a paper-coloured
ring, sitting on a dotted "now" line.

## Tokens

Defined in [`app/src/ui/tokens.css`](../app/src/ui/tokens.css). Contrast is
WCAG 2.x, measured against the paper colour of that theme.

| Token | Light | Dark | Use | Contrast (L / D) |
| --- | --- | --- | --- | --- |
| `--paper` | `#F3EFE6` | `#141311` | Background | — |
| `--ink` | `#1B1A17` | `#ECE7DC` | Text, needle, primary button | 15.2 / 15.1 |
| `--ink-2` | `#5C5649` | `#A8A194` | Secondary text, tick labels | 6.4 / 7.2 |
| `--staff` | `#D9D2C3` | `#2E2B26` | Hairlines, note lanes (decorative) | 1.3 / 1.3 |
| `--rail` / `--rail-black` | `#E9E3D6` / `#3A3731` | `#1C1B18` / `#0B0A09` | Piano-key rail | labels 5.7 / 6.7 |
| `--band` | `#E3E7DA` | `#1F2A22` | In-tune zone | — |
| `--voice` | `#D9500B` | `#F2742B` | The singer's line only | 3.6 / 6.5 (3.3 / 5.2 on band) |
| `--voice-text` | `#B23F00` | `#F2742B` | Amber used as text | 5.1 / 6.5 |

**One change from the spec:** the light-theme amber is `#D9500B`, not
`#E8590C`. The original measured 2.73:1 against the in-tune band, below the
3:1 that WCAG 1.4.11 requires for graphics. The new value passes and still
reads as signal amber.

**Banned-list check:** no gradients, no glass, no neon on black (dark mode is
warm graphite with chalk ink), no shadows, no pill badges, no emoji icons.

## Type

| Role | Face | Why |
| --- | --- | --- |
| Note names, section titles | **Fraunces** (variable, optical size 144 for the big note) | Old-style serif with soft, inked terminals. Reads like engraved notation, not a dashboard. |
| Numbers, ticks, readouts | **IBM Plex Mono** | Tabular by nature; `327.4` doesn't shimmer as it updates. |
| UI text, advice | **IBM Plex Sans** | Neutral, not Inter. The Plex family has **Plex Sans Thai** and **Plex Sans JP**, so the Thai and Japanese translations keep the same voice. |

All three are SIL OFL and will be self-hosted as subsetted WOFF2 files in
Phase 3 (`font-src 'self'`). The big note name is the only large type on
screen: `clamp(6rem, 22vw, 10rem)`, with the octave as a smaller figure
beside it (E<sub>4</sub>).

Scale: 12 · 14 · 16 · 20 · 28 · 40 · 56 px, plus the note. Spacing is a 4 px
grid; radius is 4 px for controls and 6 px for the primary button; lines are
1 px hairlines; there are no shadows.

## Components

- **Cents ruler.** ±50 ¢ with ticks every 5 ¢, longer every 10 ¢ and at ±25,
  and the tallest at 0. A sage band marks ±10 ¢. The needle is an ink line
  with a pointing triangle and a signed readout (`−12 ¢`, with a true minus
  sign). The ends are labelled "flat" and "sharp".
- **Advice line.** A triangle pointing the way you are off, plus one sentence
  in a singing teacher's voice. Wording: "Slightly flat — lift the note" (up
  to 25 ¢), "Flat — lift the note" (over 25 ¢), "In tune" (within the
  tolerance), and the sharp equivalents.
- **Clarity meter.** Five segments plus the number, so "why is it showing
  nothing?" always has a visible answer. Below the display gate (0.80) the
  note name fades to 30 % and the readout shows "—".
- **Mic-on chip.** An amber light plus the words "mic on", always visible
  while a track is live. It is the only other amber on screen, because it
  is also about your voice.
- **Bottom bar.** One primary button (ink fill) in thumb reach, with two
  secondary actions as icon plus label. Icons are hand-drawn 20 px SVG
  strokes, matching the brand mark.

## Motion

- **Needle:** a critically damped spring, ω = 18 rad/s (settles in about
  250 ms, no overshoot). With `prefers-reduced-motion` it snaps.
- **Trace:** scrolls continuously at 60 fps. With reduced motion it advances
  in 1-second steps.
- **No entrance animations,** no bounces, no confetti.

## Brand mark

A tuning fork with one cycle of a waveform leaving it: the instrument and
the signal. The fork is ink and the wave is amber, drawn on a 24-unit grid.
It is used in the favicon, the top bar and the about page, nowhere else.

## First-run screen (copy)

> **Put on headphones. Tap Start. Sing any comfortable note.**
>
> Intone listens through your microphone to work out which note you're
> singing. Everything happens on this device: your voice is never recorded
> unless you press Record, and it is never uploaded.
>
> [ Start ]  ← the browser's permission prompt appears after this tap

## Decisions for you

1. Approve the light-theme amber change (`#E8590C` → `#D9500B`).
2. Type: Fraunces + IBM Plex Mono + IBM Plex Sans (the alternative is
   Instrument Serif + JetBrains Mono + Source Sans 3).
3. Desktop navigation as top tabs (Tuner · Exercises · Range · History), and
   on phones a "More" sheet from the bottom bar.
4. Working name **Intone** (`intone` is free on npm).
