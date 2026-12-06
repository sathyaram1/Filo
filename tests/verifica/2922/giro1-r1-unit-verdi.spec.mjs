// Verifica di #2922, giro 1: con le prove nuove del lavoro i controlli di logica devono restare verdi.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());

test('r1 la sentinella dei tempi scritti a mano resta verde con le prove del salvataggio video', () => {
  const r = spawnSync(process.execPath, ['--test', join(ROOT, 'tests', 'unit', 'tempiSottoCarico.test.mjs')], {
    cwd: ROOT, encoding: 'utf8', timeout: 120_000,
  });
  const rossi = (r.stdout || '').split('\n').filter((l) => /salvaVideoStreaming/.test(l));
  expect(rossi, 'righe della sentinella sul file delle prove del salvataggio video').toEqual([]);
  expect(r.status).toBe(0);
});
