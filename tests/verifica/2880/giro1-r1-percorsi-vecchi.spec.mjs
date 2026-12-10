// Giro 1 — un documento spostato in docs/ non si cita più col percorso di prima: chi segue il rimando lo trova.
// Resta fuori la macchina a stati, che il server incorpora: lì il commento cambia solo con un lavoro server.

import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const radice = fileURLToPath(new URL('../../../', import.meta.url));
const SPOSTATI = ['COMPUTER-USE-SPEC', 'DECK-BUILDER-SPEC', 'editor-spec', 'proxy-per-tab-spec', 'ROUTINE-AUTH-SPEC',
  'ROUTINE-BRANCH-INTEGRITY', 'SPEC-CONTESTO', 'SPEC-MANUTENTORE', 'SPEC-RIDISEGNO-MAX', 'OPENSSF-BEST-PRACTICES'];
const INCORPORATI = new Set(['src/shared/feedbackTransitions.js']);

test('r1 nessun file del repo cita un documento spostato col percorso vecchio', () => {
  const re = `(^|[^/A-Za-z-])(${SPOSTATI.join('|')})\\.md`;
  let uscita = '';
  try {
    uscita = execFileSync('git', ['grep', '-nE', re, '--', '.', ':!docs/README.md', ':!tests/verifica/2880'],
      { cwd: radice, encoding: 'utf8' });
  } catch (e) { uscita = e.stdout || ''; }
  const righe = uscita.split('\n').filter(Boolean).filter((r) => !INCORPORATI.has(r.split(':')[0]));
  expect(righe).toEqual([]);
});
