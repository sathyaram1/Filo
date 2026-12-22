// Verifica #1908 giro 1. r7: per alcune protezioni le parole sono la prima parola del nome della preferenza («allenta Filo»)
// e non dicono cosa si concede. r8: un fatto ripete il titolo («Diventa: disattivato» sotto «Spegnere …»).
import { test, expect } from '../../fixtures/electron.mjs';

const pref = (app, chiave, valore) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'IMPOSTA_PREFERENZA', chiave, valore });

test('r7 le parole da scrivere dicono la cosa che si concede', async ({ app }) => {
  const altre = await pref(app, 'altre_applicazioni', 'si');
  expect(altre.needsConfirm).toBe(3);
  expect(altre.riquadro.parole, 'usare le altre applicazioni').not.toBe('allenta Filo');
  const pagine = await pref(app, 'lettura_pagine_accessi', 'si');
  expect(pagine.needsConfirm).toBe(3);
  expect(pagine.riquadro.parole, 'leggere le pagine coi tuoi accessi').not.toBe('allenta Pagine');
  const strumenti = await pref(app, 'strumenti_sviluppatori', 'si');
  expect(strumenti.needsConfirm).toBe(3);
  expect(strumenti.riquadro.parole, 'la console sui siti').not.toBe('allenta Strumenti');
});

test('r8 nessun fatto ripete il titolo', async ({ app }) => {
  const popup = await pref(app, 'blocco_popup', 'no');
  expect(popup.riquadro.fatti, '«Spegnere il blocco dei popup?» dice già che diventa disattivato').not.toContain('Diventa: disattivato');
  const tetto = await pref(app, 'limite_spesa', '800');
  expect(tetto.riquadro.fatti.join('\n'), '«Alzare il tetto di spesa da 5 € a 800 €?» dice già quanto vale oggi').not.toMatch(/^Oggi: [\d,]+ € al mese$/m);
});
