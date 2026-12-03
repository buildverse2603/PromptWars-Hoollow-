import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = await mkdtemp(path.join(tmpdir(), 'relay-dev-smoke-'));
const dbPath = path.join(tempDir, 'relay.sqlite');
const child = spawn(process.execPath, ['scripts/dev.mjs'], {
  cwd: root,
  env: {
    ...process.env,
    DB_PATH: dbPath,
    HOST: '127.0.0.1',
    JWT_SECRET: 'dev-smoke-only-secret-not-for-production',
    PORT: '8787',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
let spawnError;
const capture = (chunk) => {
  output = `${output}${chunk.toString()}`.slice(-8000);
};
child.stdout.on('data', capture);
child.stderr.on('data', capture);
child.on('error', (error) => {
  spawnError = error;
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url, validate, description) {
  const deadline = Date.now() + 30_000;
  let lastError;
  while (Date.now() < deadline) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`Dev launcher exited early with code ${child.exitCode ?? child.signalCode}.`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (validate(response)) return response;
      lastError = new Error(`${description} returned HTTP ${response.status}.`);
    } catch (error) {
      lastError = error;
    }
    await delay(250);
  }
  throw new Error(`${description} did not become ready: ${lastError?.message || 'timed out'}.`);
}

try {
  const healthResponse = await waitFor(
    'http://127.0.0.1:8787/api/health',
    (response) => response.ok,
    'API health endpoint',
  );
  assert.equal((await healthResponse.json()).ok, true, 'API health check should report a connected database.');

  const pageResponse = await waitFor(
    'http://127.0.0.1:5173/',
    (response) => response.ok,
    'Vite development server',
  );
  const page = await pageResponse.text();
  assert.match(page, /<title>Relay — messy input, verified action<\/title>/);
  assert.match(page, /src="\/src\/main\.jsx"/);
} catch (error) {
  throw new Error(`${error.message}\n${output}`);
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await Promise.race([exited, delay(5000).then(() => {
      throw new Error('Dev launcher did not shut down within 5 seconds.');
    })]);
  }
  await rm(tempDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}

console.log('Dev launcher serves the API and Vite successfully, then shuts down cleanly.');
