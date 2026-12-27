// Giro 1, rilievo 1: un'area che si riempie nella sua cartella (casa.area.kt, condividere.area.kt) non deve far diventare
// rosse le prove di tutti, o i lavori paralleli si pestano sugli stessi file di prova.

import { test, expect } from '@playwright/test';
import { esito, pronto } from './aiuto.mjs';

test.skip(!pronto(), 'serve npm run android:prepara');
test.setTimeout(15 * 60_000);

for (const [area, classe] of [['la casa porta la sua schermata', 'AttivitaPrincipaleTest'], ['Condividi si accende', 'ManifestoTest']]) {
  test(`r1 ${area}, e le prove comuni restano verdi`, () => {
    const { esiti } = esito();
    const suoi = Object.entries(esiti).filter(([k]) => k.startsWith(`${classe}: `));
    expect(suoi.filter(([, rosso]) => rosso).map(([k]) => k)).toEqual([]);
  });
}
