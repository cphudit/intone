# Security policy

Intone holds a live microphone, so we treat any way to run foreign script in
the page, or to send data off the device, as a serious vulnerability.

## Reporting a vulnerability

Please report privately through GitHub:
**Security → Report a vulnerability** on this repository (GitHub private
vulnerability reporting). Do not open a public issue.

Include the browser and version, steps to reproduce, and what an attacker
gains. We aim to acknowledge within 3 days and to ship a fix or mitigation
within 14 days for high-severity issues.

## In scope

- Script injection of any kind (XSS, CSP bypass, Trusted Types bypass)
- Any network request carrying audio, pitch data, history or recordings
- Malicious import files (session JSON, MIDI, MusicXML, URL-hash state)
  causing script execution, crashes that lose data, or resource exhaustion
- Microphone staying active after the app says it is off
- Supply-chain issues in our dependencies or GitHub Actions workflows

## Supported versions

Only the latest release and the live demo are supported.

## How the app is hardened

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#security) for the CSP,
Permissions-Policy, isolation headers and code rules, and
[PRIVACY.md](PRIVACY.md) for what is stored and where.
