# Changelog

## 0.7.0

`--no-screenshot` — Keep the JSON report and omit the screenshot.

## 0.6.0

`--fail-on-page-error` — Fail if a page error is observed during the check.

## 0.5.0

`--viewport` — Use a browser viewport as WIDTHxHEIGHT.

## 0.4.0

`--within-test-id` — Search only within matching data-testid elements.

## 0.3.0

`--exact-text` — Match the full normalized visible text, case sensitively.

## 0.2.0 (prepared locally)

- Added bounded diagnostics for failed scripts, stylesheets, fonts, and API calls. The JSON report records HTTP failures and transport errors observed during the check, with URL credentials, query strings, and fragments removed from these entries.
- Preserved the existing result rules and report fields. Network entries help explain a failure and can also accompany a passing check.
- Added real Chromium coverage for the new diagnostic paths and prepared GitHub contribution files and PR CI.

See [0.2.0 release notes](docs/releases/v0.2.0.md).

## 0.1.0 (verified local baseline)

- Initial CLI for Chromium checks of visible text, with a shared timeout, JSON report, screenshot, and stable exit codes.

See [0.1.0 release notes](docs/releases/v0.1.0.md).
