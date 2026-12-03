# Device checklist

Run before each release. The automated tests use Chromium and a fake
microphone, so this is what proves it on real hardware. Note the browser
version and device for each tick.

For each combination below, with **wired headphones** and with **AirPods or
another Bluetooth headset** where one is listed:

1. Open the app, tap Start, allow the microphone. The "mic on" chip appears.
2. Sing a comfortable note. The note name, cents and trace follow within an
   instant, with no visible lag.
3. Settings → Audio details: note the sample rate, transport and detector cost.
   A Bluetooth headset in call mode should show a warning.
4. Run the Five-note scale exercise to the end. The report appears, and the
   History tab has the session.
5. Record a take, review it, scrub it. The pitch line follows what you hear.
6. Switch away from the tab for 30 seconds. The microphone is released and the
   chip says "mic off".
7. Turn the phone's silent mode on, play the reference tone (headphones in).
8. Add to the home screen, go offline, open it. It still works.

| Device and browser | Wired | Bluetooth | Notes |
| --- | --- | --- | --- |
| iPhone, Safari | | | |
| Android phone, Chrome | | | |
| macOS, Safari | | n/a | |
| Windows, Chrome | | n/a | |
| Windows, Firefox | | n/a | |

Also with a screen reader on one platform (VoiceOver on iPhone or macOS, or
NVDA on Windows): the note and direction are announced, and every button has
a name.
