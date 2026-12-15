# BrowserProof

For the local Windows starter, build the required artifacts first. Use the prebuilt test artifacts from a matching release when available. Run `START.cmd --check` to check the local setup.


Run the tool without arguments in an interactive terminal, or use the standalone command-line option --guide.

A web app can return HTTP 200 and serve a `#root` element while users see a blank screen. BrowserProof opens the app in headless Chromium, waits for visible text, and saves a JSON report and screenshot. Use it after frontend changes or as a CI smoke check.

[Changelog](CHANGELOG.md) · [Contributing and issue reports](CONTRIBUTING.md) · [License](LICENSE)

## Run from a checkout

Requires Node.js 22 or later. Run these commands in the BrowserProof directory. Install Chromium once for the bundled Playwright version.

The CLI uses Chromium on Windows, Linux, and macOS where Playwright supports the operating system. Local release verification was performed on Windows. [Playwright system requirements](https://playwright.dev/docs/intro#system-requirements)

```powershell
npm ci
npx playwright install chromium
npm run build
node .\dist\cli.js http://localhost:5173 --expect-text "Panel administratora" --timeout-ms 15000 --out-dir ".\wyniki przeglądarki"
```

In PowerShell installations that block npm's script shims, use `npm.cmd` and `npx.cmd`. On Linux CI images that also need system dependencies, use `npx playwright install --with-deps chromium`.

## Try the included fixture

Start the fixture in one terminal with `node test/fixture.mjs`, then run these commands in a second terminal.

```sh
node dist/cli.js http://127.0.0.1:4173/ready --expect-text "Panel administratora"
node dist/cli.js http://127.0.0.1:4173/blank --expect-text "Panel administratora"
node dist/cli.js http://127.0.0.1:4173/broken-assets --expect-text "Panel administratora" --timeout-ms 3000
```

The first returns `PASS` after the text renders. The second returns `FAIL` with a screenshot of the blank page, even though its document also returns HTTP 200.
The third returns `FAIL` and identifies the application script that returned HTTP 404 in the JSON report.

Run `npm test` to build and exercise the compiled CLI with real Chromium. Run `npm pack` to build a local tarball. Try it in an empty directory with `npm install <absolute-path-to-browserproof-0.2.0.tgz>` and `npx browserproof --help`.

## After npm publication

```sh
npx playwright@1.66.0 install chromium
npx browserproof http://localhost:5173 --expect-text "Panel administratora"
```

## Results

Each check writes a timestamped, unique subdirectory under `browserproof-results` or `--out-dir`. The CLI prints the result, reason, and absolute path to `report.json`. The report records its schema version, URLs, main document HTTP status, elapsed time, uncaught JavaScript exceptions, and the relative path to `screenshot.png` or the reason that capture was unavailable.

Since 0.2.0, `networkFailures` records up to 50 HTTP 4xx/5xx responses or transport failures observed before the check result is determined. It covers scripts, stylesheets, fonts, and XHR/fetch requests. Entries include `url`, `resourceType`, `status`, and `error`. `omittedNetworkFailures` counts failures above the cap. These fields are additive in report schema version 1. They are diagnostic, so a check can still pass with entries in the list.

URLs in the new network entries omit credentials, queries, and fragments. The page path, initial and final URLs, JavaScript messages, and screenshots may still contain private information. Review the report before sharing it.

| Code | Result | Meaning |
| --- | --- | --- |
| 0 | PASS | The main document returned 2xx and expected text became visible. |
| 1 | FAIL | Navigation, HTTP status, or expected content failed the check. |
| 2 | ERROR | Invalid arguments or a tool error, such as missing Chromium or an unusable output directory. |

Navigation and text share a 10,000 ms budget by default. Text is matched as a literal substring with case and whitespace normalized. JavaScript exceptions are diagnostic. BrowserProof uses Playwright visibility rules to check rendered content. Use separate scenarios for full interaction and behavior coverage. [Playwright visibility rules](https://playwright.dev/docs/actionability#visible)

## Example AGENTS.md instruction

> After changing the frontend, start the app and run `node dist/cli.js http://localhost:5173 --expect-text "Panel administratora"` from the BrowserProof checkout. Use the actual app URL and text the changed screen should render. Report the result and link to the latest report path printed by BrowserProof.

### v0.3.0

`--exact-text` — Match the full normalized visible text, case sensitively.

### v0.4.0

`--within-test-id` — Search only within matching data-testid elements.

### v0.5.0

`--viewport` — Use a browser viewport as WIDTHxHEIGHT.

### v0.6.0

`--fail-on-page-error` — Fail if a page error is observed during the check.

### v0.8.0

`--no-screenshot` — Keep the JSON report and omit the screenshot.

## Windows starter

Open START.cmd from this folder. See [local verification](RELEASE_NOTES.md) for what was exercised.
