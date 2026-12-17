import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const client = path.join(root, 'client');
const origin = 'http://127.0.0.1:5180';
const server = spawn(process.execPath, [
  './node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5180', '--strictPort'
], { cwd: client, stdio: 'ignore', windowsHide: true });

async function waitForServer() {
  const endAt = Date.now() + 60_000;
  while (Date.now() < endAt) {
    if (server.exitCode !== null) throw new Error(`Vite exited before becoming ready (code ${server.exitCode}).`);
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error('Vite did not become ready within 60 seconds.');
}

async function stopServer() {
  if (server.exitCode !== null) return;
  server.kill('SIGTERM');
  await Promise.race([
    new Promise(resolve => server.once('exit', resolve)),
    delay(3_000)
  ]);
  if (server.exitCode === null) server.kill('SIGKILL');
}

let testExitCode = 1;
try {
  await waitForServer();
  const tests = spawn(process.execPath, [path.join(root, 'node_modules', 'playwright', 'cli.js'), 'test'], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true
  });
  testExitCode = await new Promise((resolve, reject) => {
    tests.once('error', reject);
    tests.once('exit', code => resolve(code ?? 1));
  });
} finally {
  await stopServer();
}

process.exitCode = testExitCode;
