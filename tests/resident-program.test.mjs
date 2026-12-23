import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { keepProgramResident } from '@proanima/arkvory-infrastructure';

test('passes repeat after a failure, never overlap and end with stop', async () => {
  let running = 0;
  let most = 0;
  let passes = 0;
  const kept = keepProgramResident({
    path: 'the program',
    intervalMs: 5,
    read: async (path) => {
      assert.equal(path, 'the program');
      most = Math.max(most, ++running);
      passes++;
      // Longer than the interval: a pass that waits for a held volume is not joined by another.
      await delay(20);
      running--;
      if (passes === 1) throw new Error('EIO');
    },
  });
  while (passes < 3) await delay(5);
  kept.stop();
  const seen = passes;
  await delay(60);
  assert.equal(passes, seen);
  assert.equal(most, 1);
});

test('reading a real program never keeps the process alive', async () => {
  const code = `import { keepProgramResident } from '@proanima/arkvory-infrastructure';
    keepProgramResident({ path: process.execPath });
    process.on('exit', () => console.log('ended'));`;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', code], {
    cwd: new URL('..', import.meta.url),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  const timer = setTimeout(() => child.kill('SIGKILL'), 30_000);
  const exit = await new Promise((resolve) =>
    child.on('close', (status, signal) => resolve({ status, signal })),
  );
  clearTimeout(timer);
  assert.deepEqual(exit, { status: 0, signal: null });
  assert.equal(output.trim(), 'ended');
});
