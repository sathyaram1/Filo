// Prova del giro 1 di #2928: la regola dei titoli allargata non deve prendere i titoli delle
// prove di funzioni, dove «il seguito» è il resto di un documento o di una risposta.

import { test, expect } from '@playwright/test';

const TITOLI_DI_FUNZIONI = [
  'il modello non conosce il seguito del documento finché non lo chiede con filo(esito)',
  'un documento a pagine: il modello non sa come prosegue e chiede la pagina dopo',
];

test('r1 i titoli delle prove di funzioni che parlano del seguito di un documento non sono presi', async () => {
  const { TITOLI } = await import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href);
  const presi = TITOLI_DI_FUNZIONI.filter((t) => TITOLI.some((r) => r.test(t)));
  expect(presi, 'titoli legittimi che la sentinella farebbe riscrivere').toEqual([]);
});
