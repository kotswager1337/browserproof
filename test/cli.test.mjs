import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { startFixture } from "./fixture.mjs";

const exec = promisify(execFile);
const entry = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
let temp;
let fixture;

before(async () => {
  temp = await mkdtemp(join(tmpdir(), "browserproof-test-"));
  fixture = await startFixture();
});

after(async () => {
  fixture.server.close();
  fixture.server.closeAllConnections();
  await once(fixture.server, "close");
  await rm(temp, { recursive: true, force: true });
});

async function cli(args, env = process.env) {
  try {
    const output = await exec(process.execPath, [entry, ...args], { timeout: 45_000, env });
    return { ...output, code: 0 };
  } catch (error) {
    if (typeof error.code !== "number") throw error;
    return error;
  }
}

async function check(url, expected, { outDir = join(temp, "Łódź wyniki"), timeout = "1500", env } = {}) {
  const output = await cli([url, "--expect-text", expected, "--out-dir", outDir, "--timeout-ms", timeout], env);
  const reportPath = /^Report: (.+)$/m.exec(output.stdout)?.[1];
  assert.ok(reportPath, output.stderr || output.stdout);
  assert.match(relative(outDir, reportPath), /^\d{4}-\d{2}-\d{2}T[^/\\]+[/\\]report\.json$/);
  const report = JSON.parse(await readFile(reportPath, "utf8"));
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.initialUrl, url);
  assert.equal(report.expectedText, expected);
  assert.ok(report.durationMs >= 0);
  assert.match(output.stdout, new RegExp(`^${report.result} — `));
  return { code: output.code, report, reportPath };
}

async function verifyScreenshot(report, reportPath) {
  assert.equal(report.screenshot, "screenshot.png");
  assert.equal(report.screenshotError, null);
  const png = await readFile(join(dirname(reportPath), report.screenshot));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 1280);
  assert.equal(png.readUInt32BE(20), 800);
}

test("delayed literal text passes after a redirect, ignoring case and whitespace", async () => {
  const { code, report, reportPath } = await check(`${fixture.url}/redirect`, "PANEL\t administratora [V1]");
  assert.equal(code, 0);
  assert.equal(report.finalUrl, `${fixture.url}/ready`);
  assert.equal(report.httpStatus, 200);
  await verifyScreenshot(report, reportPath);
});

for (const path of ["/blank", "/hidden"]) {
  test(`${path} fails with a report and screenshot`, async () => {
    const { code, report, reportPath } = await check(fixture.url + path, "Panel administratora");
    assert.equal(code, 1);
    assert.equal(report.result, "FAIL");
    assert.equal(report.httpStatus, 200);
    assert.match(report.reason, /not visible/);
    await verifyScreenshot(report, reportPath);
  });
}

test("a visible match after a hidden match passes", async () => {
  assert.equal((await check(`${fixture.url}/mixed`, "Panel administratora")).code, 0);
});

test("HTTP 500 fails even when the expected text is visible", async () => {
  const { code, report, reportPath } = await check(`${fixture.url}/error`, "Panel administratora");
  assert.equal(code, 1);
  assert.equal(report.httpStatus, 500);
  assert.match(report.reason, /HTTP 500/);
  await verifyScreenshot(report, reportPath);
});

test("a JavaScript exception is recorded without failing a visible page", async () => {
  const { code, report } = await check(`${fixture.url}/exception`, "Panel administratora");
  assert.equal(code, 0);
  assert.deepEqual(report.javascriptErrors, ["fixture exploded"]);
});

test("a broken script explains a blank HTTP 200 page without leaking its query", async () => {
  const { code, report, reportPath } = await check(`${fixture.url}/broken-assets`, "Panel administratora", {
    timeout: "3500",
  });
  assert.equal(code, 1, report.reason);
  assert.equal(report.httpStatus, 200);
  assert.deepEqual(report.networkFailures, [
    { url: `${fixture.url}/missing-client.js`, resourceType: "script", status: 404, error: null },
  ]);
  assert.equal(report.omittedNetworkFailures, 0);
  await verifyScreenshot(report, reportPath);
});

test("transport failure is diagnostic when the expected content is visible", async () => {
  const { code, report } = await check(`${fixture.url}/transport-error`, "Panel administratora", {
    timeout: "10000",
  });
  assert.equal(code, 0, report.reason);
  assert.equal(report.networkFailures.length, 1);
  const [failure] = report.networkFailures;
  assert.equal(failure.url, `${fixture.url}/drop`);
  assert.equal(failure.resourceType, "fetch");
  assert.equal(failure.status, null);
  assert.match(failure.error, /net::ERR_/);
});

test("report entry limit keeps a count of the omitted failures", async () => {
  const { code, report } = await check(`${fixture.url}/noisy`, "Panel administratora", {
    timeout: "10000",
  });
  assert.equal(code, 0, report.reason);
  assert.equal(report.networkFailures.length, 50);
  assert.ok(report.networkFailures.every((failure) => failure.status === 404));
  assert.equal(report.omittedNetworkFailures, 3);
});

test("navigation that stalls at DOMContentLoaded fails within the navigation budget", async () => {
  const { code, report } = await check(`${fixture.url}/slow`, "Panel administratora");
  assert.equal(code, 1);
  assert.equal(report.httpStatus, 200);
  assert.match(report.reason, /DOMContentLoaded/);
});

test("the text wait spends only the time left after navigation", async () => {
  const { code, report } = await check(`${fixture.url}/shared-budget`, "Panel administratora", {
    timeout: "1200",
  });
  assert.equal(code, 1);
  assert.equal(report.httpStatus, 200);
  assert.match(report.reason, /not visible within the shared 1200 ms/);
});

test("a closed local server gives exit code 1", async () => {
  const stopped = await startFixture();
  stopped.server.close();
  await once(stopped.server, "close");
  const { code, report } = await check(stopped.url, "Panel administratora");
  assert.equal(code, 1);
  assert.match(report.reason, /Navigation failed/);
  assert.equal(report.httpStatus, null);
  assert.ok(report.screenshotError);
});

test("help, version, and invalid arguments", async () => {
  assert.match((await cli(["--help"])).stdout, /Usage: browserproof/);
  assert.equal((await cli(["--version"])).stdout.trim(), "0.8.0");
  for (const args of [
    [], ["file:///tmp/demo", "--expect-text", "text"], [fixture.url, "--expect-text", " "],
    [fixture.url, "--expect-text", "text", "--timeout-ms", "1.5"],
    [fixture.url, "--expect-text", "text", "--timeout-ms", "9007199254740992"],
  ]) {
    const output = await cli(args);
    assert.equal(output.code, 2);
    assert.match(output.stderr, /ERROR/);
  }
});

test("a missing browser produces a report with installation instructions", async () => {
  const { code, report } = await check(fixture.url, "text", {
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(temp, "missing browsers") },
  });
  assert.equal(code, 2);
  assert.equal(report.result, "ERROR");
  assert.match(report.reason, /npx playwright@1\.66\.0 install chromium/);
  assert.deepEqual(report.networkFailures, []);
  assert.equal(report.omittedNetworkFailures, 0);
});

test("an inaccessible output directory gives a terminal error", async () => {
  const file = join(temp, "already a file");
  await writeFile(file, "");
  const output = await cli([fixture.url, "--expect-text", "text", "--out-dir", file]);
  assert.equal(output.code, 2);
  assert.match(output.stderr, /Could not save report/);
});

test("concurrent processes preserve both reports in a shared directory", async () => {
  const outDir = join(temp, "wspólne wyniki");
  const runs = await Promise.all([
    check(`${fixture.url}/mixed`, "Panel administratora", { outDir, timeout: "9007199254740991" }),
    check(`${fixture.url}/mixed`, "Panel administratora", { outDir }),
  ]);
  assert.deepEqual(runs.map(({ code }) => code), [0, 0]);
  assert.notEqual(runs[0].reportPath, runs[1].reportPath);
  assert.equal((await readdir(outDir)).length, 2);
});
