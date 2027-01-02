// #3801 giro 1, rilievo 1: un documento illeggibile fra migliaia non deve dire al manutentore di buttare tutti i numeri.
import { test, expect } from '@playwright/test';
import { righeUso } from '../../../scripts/lib/manutentoreModelli.mjs';

test('r1 un documento illeggibile fra migliaia: si dice, e decide chi legge', () => {
  const giorno = { giorno: '2026-12-31', usi: 5120, visto: { s1: 5120 }, fine: { s5: 5120 }, errori: {}, spesaUsd: 3.2 };
  const testo = righeUso({ giorni: [giorno], dal: '2026-12-18', nonLetti: 1 }).join('\n');
  expect(testo).toMatch(/1 document/);
  expect(testo).not.toMatch(/Non decidere/);
});
