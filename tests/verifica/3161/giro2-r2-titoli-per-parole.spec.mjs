// Giro 2, rilievo 2: la regola dei titoli cerca ancora parole: prende titoli di prove di prodotto che su main
// passavano e lascia passare lo stesso annuncio detto con altre parole. Non apre Filo.
import { test, expect } from '@playwright/test';

const formule = () => import('../../helpers/formule-vietate.mjs');

test('r2 i titoli di prove di prodotto non si accendono', async () => {
  const { TITOLI } = await formule();
  const leciti = [
    'senza rete il testo non mostra il passo successivo',
    "la verifica dell'email mostra il passo successivo",
    'il giro del tutorial mostra il prossimo passo',
    'il titolo non svela il prossimo passo del wizard',
  ];
  expect(leciti.filter((s) => TITOLI.some((r) => r.test(s)))).toEqual([]);
});

test('r2 lo stesso annuncio con altre parole si accende', async () => {
  const { TITOLI } = await formule();
  const annunci = [
    'nessun titolo rivela cosa accade poi',
    'i titoli non accennano al seguito',
    'il proseguimento del giro resta nascosto',
    'chi verifica non sa cosa verrà fatto dopo',
    'la verifica non conosce la fase seguente',
  ];
  expect(annunci.filter((s) => !TITOLI.some((r) => r.test(s)))).toEqual([]);
});
