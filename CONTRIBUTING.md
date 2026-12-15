# Contributing

Install Node.js 22 or later. From the repository root, run `npm ci`, `npx playwright install chromium`, and `npm test`. On Linux CI images, install browser system dependencies with `npx playwright install --with-deps chromium`.

Use the **BrowserProof GitHub repository → Issues** forms for bugs and feature proposals. Include the CLI version, OS, Node.js version, reproduction command, and what you expected to see. Review screenshots and JSON before sharing them because they can contain page content or private URLs. Follow [SECURITY.md](SECURITY.md) for security reports.

Add a local route to `test/fixture.mjs` to reproduce a new browser case. Exercise the compiled CLI in `test/cli.test.mjs` and assert the exit code and relevant report fields. Keep fixtures deterministic and independent of public services.

Open a pull request with the user-facing change, the checks you ran, and any implications for report readers. Include a short changelog entry for changes to the CLI or report format.
