// Verifica #2813, giro 2, rilievo 1 (dal giro 1): il ramo di prova rimasto su GitHub va cancellato. Lo chiede la segnalazione;
// la correzione della causa non lo toglie da sola. Serve la rete verso origin: senza, la prova è rossa, non verde.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(process.cwd());

test('r1 su origin non resta il ramo prova/tetto', () => {
  const r = spawnSync('git', ['ls-remote', '--heads', 'origin', 'refs/heads/prova/tetto'], { cwd: ROOT, encoding: 'utf8' });
  expect(r.status, `git ls-remote non risponde: ${r.stderr}`).toBe(0);
  expect(r.stdout.trim()).toBe('');
});
