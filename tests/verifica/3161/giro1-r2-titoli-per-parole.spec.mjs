// Giro 1, rilievo 2: la regola dei titoli cerca parole e non quello che il titolo annuncia: prende titoli di prove
// di prodotto e lascia passare lo stesso annuncio detto con altre parole. Non apre Filo.
import { test, expect } from '@playwright/test';

const formule = () => import('../../helpers/formule-vietate.mjs');

test('r2 i titoli di prove di prodotto non si accendono', async () => {
  const { TITOLI } = await formule();
  const leciti = [
    'il testo dice cosa succede dopo il clic',
    'il documento spiega cosa succede dopo il salvataggio',
    'il titolo della scheda mostra il prossimo passo',
    "il titolo lungo mostra il seguito all'hover",
  ];
  expect(leciti.filter((s) => TITOLI.some((r) => r.test(s)))).toEqual([]);
});

test('r2 lo stesso annuncio con altre parole si accende', async () => {
  const { TITOLI } = await formule();
  const annunci = [
    'chi verifica non conosce il passo successivo',
    'la critica ignora cosa viene dopo',
    'i titoli non svelano il resto del lavoro',
    'il passo dopo la verifica resta nascosto ai titoli',
  ];
  expect(annunci.filter((s) => !TITOLI.some((r) => r.test(s)))).toEqual([]);
});
