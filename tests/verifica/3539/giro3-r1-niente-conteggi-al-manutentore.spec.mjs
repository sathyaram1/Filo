// Verifica #3539, giro 3: l'owner ha scelto di togliere i conteggi nuovi da ciò che legge il manutentore (D-629, opzione 1).
import { test, expect } from '@playwright/test';
import { righeStato } from '../../../scripts/manutentore.mjs';

test('r1 il quadro del manutentore non dice quanti lavori sono ripartiti in conflitto con main', () => {
  const righe = righeStato({ pause: {}, voci: {}, segnali: [], ripartiteColConflitto: { giorni: 7, volte: 1, numeri: ['1829'] } });
  expect(righe.join('\n')).toContain('Segnali non letti (0):');
  expect(righe.join('\n')).not.toMatch(/ripartiti da soli/i);
});
