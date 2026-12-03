# Ideas for first contributions

Ready to copy into GitHub issues, each labelled `good first issue` plus one of
the topics below. Each is small and has a clear "done".

## Translations

1. **Thai translation.** Copy `app/src/i18n/en.json` to `th.json`; translate every value.
2. **Japanese translation.** Same, and check how Japanese singers name notes (ドレミ or CDE).
3. **Spanish or Portuguese translation.** Same; check the solfège names.
4. **Language picker.** Add a setting that chooses the language, falling back to English. Done when a second `*.json` is used and a test checks that every key exists in each file.

## Exercises

5. **Descending scale.** A five-note scale starting at the top. Done when it is selectable, drawn in the preview, and has a test of its notes.
6. **Octave arpeggio held on the top note.** Done when the plan has a long final note and a test.
7. **Lip trill or "hum" warm-up with a steady drone.** A sustained exercise that plays the drone throughout (headphones required). Done when it plays and scores.

## App

8. **Dark and light theme preview in Settings.** Done when the selected theme shows a small swatch.
9. **Show the report's heat strip in History.** Done when the last session's heat strip appears under the chart.
10. **A "tolerance" shown in the report in words** ("±10 cents is tight; ±25 is relaxed"). Done when the report's metric label explains it.
11. **Storage warning.** Use `navigator.storage.estimate()` to warn when the browser's quota is nearly full. Done when a message appears above 80 %, with a test of the threshold.
12. **Keyboard shortcut help.** A `?` key that lists the shortcuts. Done when it opens, closes with Escape, and is reachable by keyboard.

## Engine

13. **Add a pYIN-style probabilistic voicing to the cross-check report.** Done when `bench/crosscheck.md` shows the difference in voicing decisions.
14. **A new synthetic fixture:** a breathy voice. Done when it is in the benchmark and the results table.

## Accessibility

15. **Screen-reader pass.** Test one platform and report what is announced during a scale. Done when the findings are an issue with fixes proposed.
