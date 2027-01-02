// Giro 1, rilievo 1 (#4475): gli spec verdi che stavano sulla macchina di uno rosso si perdono.
import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lanciaInGithub } from '../../../scripts/lib/prove-in-github.mjs';

const SHA = 'a'.repeat(40);
const ORA = '2027-01-02T10:00:00.0000000Z ';
const REGISTRO = [
  'Running 2 tests using 1 worker',
  '  ✓  1 tests/buono.spec.mjs:3:1 › la casella si apre (1.0s)',
  '  ✘  2 tests/rotto.spec.mjs:3:1 › la casella resta piena (1.0s)',
  '  ✘  3 tests/rotto.spec.mjs:3:1 › la casella resta piena (retry #1) (1.0s)',
  '  ✘  4 tests/rotto.spec.mjs:3:1 › la casella resta piena (retry #2) (1.0s)',
  '  1) tests/rotto.spec.mjs:3:1 › la casella resta piena ─────────',
  '    Error: vuota',
  '  1 failed',
  '    tests/rotto.spec.mjs:3:1 › la casella resta piena ─────────',
  '  1 passed (5.0s)',
  '##[error]Process completed with exit code 1.',
].map((r) => ORA + r).join('\n');

test('r1: uno spec passato resta verde anche se un altro sulla stessa macchina di GitHub è rosso', () => {
  const cartella = mkdtempSync(join(tmpdir(), 'filo-4475-'));
  const gh = (args) => {
    const url = args.find((a) => a.startsWith('repos/'));
    if (url.endsWith('/dispatches')) return '{"workflow_run_id":7}';
    if (url.endsWith('/logs')) return REGISTRO;
    if (url.includes('/jobs')) {
      return JSON.stringify({ jobs: [{ id: 1, name: 'spec 1', status: 'completed', conclusion: 'failure', steps: [{ name: 'Prove', conclusion: 'failure' }] }] });
    }
    return JSON.stringify({ id: 7, head_sha: SHA, status: 'completed' });
  };
  try {
    const parti = [{ nome: 'spec 1', lanci: ['tests/buono.spec.mjs tests/rotto.spec.mjs'], specs: ['tests/buono', 'tests/rotto'] }];
    const esiti = lanciaInGithub({ repo: 'io/filo', branch: 'worker/x', sha: SHA, parti, cartella, gh, aspetta: () => {} }).attendi();
    expect(esiti.verdi).toEqual(['tests/buono']);
  } finally { rmSync(cartella, { recursive: true, force: true }); }
});
