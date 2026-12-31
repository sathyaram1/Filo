// Il server dà lo stesso codice per un originale chiuso e per uno aperto ma fermo per sicurezza: la frase deve valere per
// tutti e due (#3798).
import { test, expect } from '@playwright/test';
import { righeApplicato } from '../../../scripts/giro-lettura.mjs';

test('r1 — doppione di un originale fermo per sicurezza: la frase non dice soltanto che è chiuso', () => {
  const riga = righeApplicato({ doppioniNonArchiviati: [{ numero: '11', motivo: 'originale_chiuso' }] }).find((r) => r.includes('#11'));
  expect(riga).toMatch(/ferm|sicurezza|blocc/i);
});
