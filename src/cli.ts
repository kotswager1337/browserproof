#!/usr/bin/env node
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Page } from "playwright";
import { collectNetworkFailures, type NetworkDiagnostics } from "./network-failures.js";

const guide = "Quick start\n\n1. Run node test/fixture.mjs from the checkout.\n2. Run browserproof http://127.0.0.1:4173/ready --expect-text \"Panel administratora\".\n3. Open the JSON report and screenshot.";

const help = `Usage: browserproof <http(s)://url> --expect-text <text> [options]

  --expect-text <text>  Visible text to search for (required)
  --timeout-ms <ms>     Shared navigation and text timeout (default: 10000)
  --out-dir <path>     Report directory (default: browserproof-results)
  --exact-text  Match the full normalized visible text, case sensitively
  --within-test-id  Search only within matching data-testid elements
  --viewport  Use a browser viewport as WIDTHxHEIGHT
  --fail-on-page-error  Fail if a page error is observed during the check
  --no-screenshot  Keep the JSON report and omit the screenshot
  --guide  Show the walkthrough
  --help               Show usage
  --version            Show the package version`;

const exitCodes = { PASS: 0, FAIL: 1, ERROR: 2 } as const;
const startupTimeout = 30_000;
const artifactTimeout = 5_000;
const require = createRequire(import.meta.url);

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function argumentsFromCli() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "expect-text": { type: "string" },
      "timeout-ms": { type: "string", default: "10000" },
      "out-dir": { type: "string", default: "browserproof-results" },
      "exact-text": { type: "boolean" },
      "within-test-id": { type: "string" },
      "viewport": { type: "string" },
      "fail-on-page-error": { type: "boolean" },
      "no-screenshot": { type: "boolean" },
      help: { type: "boolean" },
      version: { type: "boolean" },
    },
  });
  if (values.help) return { action: "help" } as const;
  if (values.version) return { action: "version" } as const;

  const url = URL.canParse(positionals[0]) ? new URL(positionals[0]) : null;
  if (positionals.length !== 1 || !url || !["http:", "https:"].includes(url.protocol)) {
    throw new Error("Provide exactly one HTTP or HTTPS URL.");
  }
  const expectedText = values["expect-text"];
  if (!expectedText?.trim()) throw new Error("--expect-text must contain non-whitespace text.");
  const timeoutMs = Number(values["timeout-ms"]);
  if (!/^\d+$/.test(values["timeout-ms"]) || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error("--timeout-ms must be a positive safe integer.");
  }
  if (!values["out-dir"].trim()) throw new Error("--out-dir must contain a path.");
  if (values["within-test-id"] !== undefined && !values["within-test-id"].trim()) {
    throw new Error("--within-test-id must contain non-whitespace text.");
  }
  const shape = values.viewport ?? "1280x800";
  const dimensions = /^(\d{1,4})x(\d{1,4})$/.exec(shape);
  if (!dimensions || Number(dimensions[1]) < 1 || Number(dimensions[2]) < 1) {
    throw new Error("--viewport must use WIDTHxHEIGHT with dimensions from 1 to 9999.");
  }
  const viewport = { width: Number(dimensions[1]), height: Number(dimensions[2]) };
  return { action: "check", "no-screenshot": values["no-screenshot"], "fail-on-page-error": values["fail-on-page-error"], viewport, "within-test-id": values["within-test-id"], "exact-text": values["exact-text"], url: positionals[0], expectedText, timeoutMs, outDir: values["out-dir"] } as const;
}

type Check = Extract<ReturnType<typeof argumentsFromCli>, { action: "check" }>;

class DeadlineError extends Error {}

async function beforeDeadline<T>(work: () => Promise<T>, deadline: number): Promise<T> {
  if (performance.now() >= deadline) throw new DeadlineError();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    const tick = () => {
      const remaining = deadline - performance.now();
      if (remaining <= 0) reject(new DeadlineError());
      else timer = setTimeout(tick, Math.min(Math.ceil(remaining), 2_147_483_647));
    };
    tick();
  });
  try {
    return await Promise.race([expired, work()]);
  } finally {
    clearTimeout(timer);
  }
}

async function check(options: Check, directory: string) {
  const started = performance.now();
  const report = {
    schemaVersion: 1,
    result: "ERROR" as keyof typeof exitCodes,
    reason: "",
    initialUrl: options.url,
    finalUrl: null as string | null,
    expectedText: options.expectedText,
    httpStatus: null as number | null,
    durationMs: 0,
    javascriptErrors: [] as string[],
    screenshot: null as string | null,
    screenshotError: null as string | null,
  };
  let browser: Browser | undefined;
  let page: Page | undefined;
  let stopNetworkCollection: (() => void) | undefined;
  const networkDiagnostics: NetworkDiagnostics = {
    networkFailures: [],
    omittedNetworkFailures: 0,
  };
  let phase = "launch";
  let collectingStatus = true;
  const unacceptableStatus = () => {
    const status = report.httpStatus;
    if (status === null) return "The main document did not return an HTTP status.";
    return status < 200 || status >= 300 ? `The main document returned HTTP ${status}.` : null;
  };
  try {
    browser = await chromium.launch({ headless: true, timeout: startupTimeout });
    phase = "page setup";
    page = await beforeDeadline(
      () => browser!.newPage({ viewport: options.viewport }),
      performance.now() + artifactTimeout,
    );
    const openedPage = page;
    stopNetworkCollection = collectNetworkFailures(page, networkDiagnostics);
    page.on("pageerror", (error) => report.javascriptErrors.push(error.message));
    page.on("response", (response) => {
      const request = response.request();
      if (collectingStatus && request.isNavigationRequest() && request.frame() === openedPage.mainFrame()) {
        report.httpStatus = response.status();
      }
    });

    phase = "navigation";
    const deadline = performance.now() + options.timeoutMs;
    const response = await beforeDeadline(
      () => openedPage.goto(options.url, { waitUntil: "domcontentloaded", timeout: 0 }),
      deadline,
    );
    report.httpStatus = response?.status() ?? report.httpStatus;
    if (!unacceptableStatus()) {
      phase = "visible text";
      const scope = options["within-test-id"] ? page.getByTestId(options["within-test-id"]) : page;
      const visible = scope.getByText(options.expectedText, { exact: options["exact-text"] }).filter({ visible: true }).first();
      await beforeDeadline(() => visible.waitFor({ state: "visible", timeout: 0 }), deadline);
      if (performance.now() >= deadline) throw new DeadlineError();
    }
    const statusReason = unacceptableStatus() ??
      (options["fail-on-page-error"] && report.javascriptErrors.length
        ? "The page raised an uncaught JavaScript error during the check."
        : null);
    report.result = statusReason ? "FAIL" : "PASS";
    report.reason = statusReason ?? "Expected text is visible.";
  } catch (error) {
    if (phase === "launch" && message(error).includes("Executable doesn't exist")) {
      const { version } = require("playwright/package.json") as { version: string };
      report.reason = `Chromium is missing. Run: npx playwright@${version} install chromium`;
    } else if (error instanceof DeadlineError && (phase === "navigation" || phase === "visible text")) {
      report.result = "FAIL";
      report.reason = phase === "navigation"
        ? `Navigation did not reach DOMContentLoaded within ${options.timeoutMs} ms.`
        : `Expected text was not visible within the shared ${options.timeoutMs} ms timeout.`;
    } else if (phase === "navigation" && browser?.isConnected() && page && !page.isClosed()) {
      report.result = "FAIL";
      report.reason = `Navigation failed: ${message(error).split("\n")[0]}`;
    } else {
      report.reason = error instanceof DeadlineError
        ? `Browser ${phase} timed out.`
        : `Browser ${phase} failed: ${message(error).split("\n")[0]}`;
    }
  } finally {
    collectingStatus = false;
    stopNetworkCollection?.();
    if (page && /^https?:/.test(page.url())) {
      report.finalUrl = page.url();
      if (!options["no-screenshot"]) try {
        const screenshot = await page.screenshot({ timeout: artifactTimeout });
        await writeFile(join(directory, "screenshot.png"), screenshot, {
          signal: AbortSignal.timeout(artifactTimeout),
        });
        report.screenshot = "screenshot.png";
      } catch (error) {
        report.screenshotError = message(error).split("\n")[0];
      }
    } else {
      if (!options["no-screenshot"]) report.screenshotError = "No HTTP(S) page was opened.";
    }
    if (browser) {
      try {
        await beforeDeadline(() => browser!.close(), performance.now() + artifactTimeout);
      } catch (error) {
        report.result = "ERROR";
        report.reason = error instanceof DeadlineError
          ? "Browser shutdown timed out."
          : `Browser shutdown failed: ${message(error)}`;
      }
    }
  }
  report.durationMs = Math.round(performance.now() - started);
  return { ...report, ...networkDiagnostics };
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if ((args.length === 0 && process.stdout.isTTY) || (args.length === 1 && args[0] === "--guide")) {
    console.log(guide);
    return 0;
  }
  const options = argumentsFromCli();
  if (options.action === "help") {
    console.log(help);
    return 0;
  }
  if (options.action === "version") {
    const manifest = await readFile(new URL("../package.json", import.meta.url), "utf8");
    console.log(JSON.parse(manifest).version);
    return 0;
  }

  const outDir = resolve(options.outDir);
  const stamp = new Date().toISOString().replaceAll(":", "-");
  let reportPath: string | undefined;
  try {
    const directory = await beforeDeadline(async () => {
      await mkdir(outDir, { recursive: true });
      return mkdtemp(join(outDir, `${stamp}-`));
    }, performance.now() + artifactTimeout);
    reportPath = join(directory, "report.json");
    const report = await check(options, directory);
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, {
      signal: AbortSignal.timeout(artifactTimeout),
    });
    console.log(`${report.result} — ${report.reason}\nReport: ${reportPath}`);
    return exitCodes[report.result];
  } catch (error) {
    const reason = error instanceof DeadlineError ? "Output directory setup timed out." : message(error);
    throw new Error(`Could not save report in "${reportPath ?? outDir}": ${reason}`);
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`ERROR — ${message(error)}`);
  process.exitCode = exitCodes.ERROR;
}
