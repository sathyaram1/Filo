// #4217 giro 1, r2: il server dice che il lavoro si è chiuso, e chi l'ha consegnato non deve leggere che prosegue.
import { test, expect } from '@playwright/test';
import { fixedReplyText, verifierReplyText } from '../../../scripts/lib/dispatch-record.mjs';

test('r2 la verifica che chiude un lavoro vuoto lo dice', () => {
  const t = verifierReplyText({ outcome: 'pass', derived: [], chiuso: true }, 'x');
  expect(t).toMatch(/chius/i);
  expect(t).not.toMatch(/prosegue verso il controllo di sicurezza/);
});

test('r2 il riallineamento che chiude un lavoro vuoto lo dice', () => {
  for (const giro of ['pieno', 'nessuno']) {
    const t = fixedReplyText('x', { outcome: 'fixed', status: 'done', giro, chiuso: true });
    expect(t).toMatch(/chius/i);
    expect(t).not.toMatch(/torna in coda|passa al controllo/);
  }
});
