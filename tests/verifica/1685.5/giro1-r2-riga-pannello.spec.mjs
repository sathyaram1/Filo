// #1685.5 giro 1, rilievo 2 — la riga di un pannello ancora da confermare (l'eliminazione dall'archivio) è la stessa
// nel diario in diretta e nella chat riaperta.

import { test, expect } from '../../fixtures/electron.mjs';

test('r2 l\'eliminazione dall\'archivio ancora da confermare: la stessa riga in diretta e riaperta', async ({ app }) => {
  const r = await app.evaluate(() => {
    const E = globalThis.SN_ESITO;
    const RA = globalThis.SN_RIGHE_ATTIVITA;
    const a = { type: 'CANCELLA_ARCHIVIO', query: 'vecchie ricette', _executed: false, _domanda: 'chiede' };
    const voce = E.voceArchivio(JSON.parse(JSON.stringify(E.voceArchivio(a))));
    return { diretta: RA.riga(a).text, riaperta: E.rigaDellaVoce(voce).testo };
  });
  expect(r.riaperta, 'la chat riaperta dice la riga del diario in diretta').toBe(r.diretta);
});
