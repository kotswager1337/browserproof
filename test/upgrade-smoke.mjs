import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [entry, stage] = process.argv.slice(2);
const exec = promisify(execFile);
const server = createServer((request, response) => {
  response.setHeader('content-type', 'text/html');
  response.end('<div data-testid="outside">Ready outside</div><div data-testid="target">Ready</div>' +
    '<script>throw new Error("synthetic error")</script>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const cases = {
    1: [['--exact-text'], 'Read', 1],
    2: [['--within-test-id','target'], 'Ready outside', 1],
    3: [['--viewport','480x320'], 'Ready', 0],
    4: [['--fail-on-page-error'], 'Ready', 1],
    5: [['--no-screenshot'], 'Ready', 0],
  };
  const [flags, expected, code] = cases[stage];
  const out = 'smoke-' + stage;
  const args = [entry, 'http://127.0.0.1:' + server.address().port, '--expect-text', expected,
    '--out-dir', out, '--timeout-ms', '1500', ...flags];
  const result = await exec(process.execPath, args).catch(error => error);
  assert.equal(result.code ?? 0, code, result.stderr ?? '');
  const [directory] = await readdir(out);
  const report = JSON.parse(await readFile(join(out,directory,'report.json')));
  if (stage === '3') {
    const png = await readFile(join(out,directory,'screenshot.png'));
    assert.equal(png.readUInt32BE(16),480);
    assert.equal(png.readUInt32BE(20),320);
  }
  if (stage === '4') assert.match(report.reason, /uncaught JavaScript error/);
  if (stage === '5') assert.equal(report.screenshot, null);
  console.log('PASS installed BrowserProof stage ' + stage);
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
