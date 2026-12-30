// #2414, giro 1, r1: il PC che chiede la fusione deve leggere quale file il server ha trovato rotto: git non segnala niente.
import { test, expect } from '@playwright/test';
import { classifyOwnerMerge, classifyServerMerge, messageForOwnerMerge, messageForServerMerge } from '../../../scripts/lib/owner-merge.mjs';

const PERCHE = 'git unisce src/x.js senza segnalare conflitti, ma il file unito ha un errore di sintassi';

test('r1 npm run finish dice il file', () => {
  const r = classifyOwnerMerge(200, { result: { ok: true, result: 'conflict', reason: `conflitto di merge: ${PERCHE}` } });
  expect(messageForOwnerMerge(r, 'claude/x')).toContain('src/x.js');
});

test('r1 server:fondi dice il file che il server gli manda', () => {
  const r = classifyServerMerge(200, { result: { ok: true, result: 'conflitto', detail: PERCHE } });
  expect(messageForServerMerge(r, 'claude/x')).toContain('src/x.js');
});
