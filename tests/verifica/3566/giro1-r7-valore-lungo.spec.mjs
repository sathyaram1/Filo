// Giro 1, rilievo 7: in una riga col valore a destra il nome della voce si legge sempre. Qui, coi caratteri ingranditi,
// due righe con nomi diversi e lo stesso valore vengono identiche.

import { test, expect } from '@playwright/test';
import { esito, pronto } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

test('r7 un valore lungo non cancella il nome della voce', () => {
  const { immagini } = esito();
  const impronta = (vista) => Object.entries(immagini).find(([nome]) => nome.startsWith(`${vista}_`))[1].impronta;
  expect(impronta('VistaSpeso')).not.toBe(impronta('VistaTetto'));
});
