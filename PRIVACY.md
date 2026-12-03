# Privacy

**Your voice never leaves your device.**

- All audio analysis runs in your browser. Nothing is uploaded.
- After the first page load the app makes **zero network requests**. An
  automated test fails the build if it ever makes one while the mic is on.
- There are no accounts, no cookies, no analytics, no ads and no third-party
  scripts. The Content-Security-Policy (`connect-src 'self'`) blocks the page
  from talking to any other server.
- Settings, practice history and recordings are stored only in your
  browser (localStorage and IndexedDB). Nothing is recorded unless you press
  **Record**; a finished exercise saves only its numbers, not your voice. One
  "Delete all my data" button (History tab) removes everything.
- A history export is a file you save yourself. The app never sends it anywhere.
- For offline use the app stores its own files in your browser's cache. That
  cache holds the app, never your data.
- The microphone stops when you pause, after 5 minutes idle, or when the tab
  has been hidden for 30 seconds. A "mic is on" indicator is always visible
  while it is running.

## How to verify this yourself

1. Open the browser developer tools, Network tab.
2. Start the tuner and sing.
3. No requests appear.

The headers that enforce this are in
[`app/public/_headers`](app/public/_headers).

## If this ever changes

If analytics are ever added they will be cookieless, self-hostable, opt-in,
and documented here before release.
