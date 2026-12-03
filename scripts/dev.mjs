/**
 * Runs the API and the Vite dev server together with prefixed, colourised logs.
 * Ctrl+C stops both.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const children = [];
let stopping = false;
let webStartTimer;

function run(name, color, command, args) {
  const child = spawn(command, args, {
    cwd: root,
    env: { ...process.env, FORCE_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tag = `\x1b[${color}m${name.padEnd(6)}\x1b[0m`;
  const pipe = (stream, out) => {
    let buffered = '';
    stream.on('data', (chunk) => {
      buffered += chunk.toString();
      const lines = buffered.split('\n');
      buffered = lines.pop() ?? '';
      for (const line of lines) out.write(`${tag} ${line}\n`);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('error', (error) => {
    console.error(`${tag} failed to start: ${error.message}`);
    shutdown();
  });
  child.on('exit', (code) => {
    if (code && code !== 0) console.error(`${tag} exited with code ${code}`);
    shutdown();
  });
  children.push(child);
  return child;
}

function shutdown() {
  if (stopping) return;
  stopping = true;
  clearTimeout(webStartTimer);
  const exits = children.map((child) =>
    child.exitCode !== null || child.signalCode !== null
      ? Promise.resolve()
      : new Promise((resolve) => child.once('exit', resolve)),
  );
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  }
  const timeout = setTimeout(() => process.exit(0), 5000);
  Promise.all(exits).then(() => {
    clearTimeout(timeout);
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

run('api', '36', process.execPath, ['server/index.js']);
webStartTimer = setTimeout(() => {
  if (stopping) return;
  run('web', '35', process.execPath, [
    path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--config',
    'web/vite.config.js',
  ]);
}, 700);

console.log('\n  Relay dev — UI http://127.0.0.1:5173  ·  API http://127.0.0.1:8787\n');
