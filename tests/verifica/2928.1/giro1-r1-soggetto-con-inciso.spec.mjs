// Prova del giro 1 di #2928.1: la regola stretta sul soggetto deve ancora riconoscere chi verifica quando fra lui e
// «non sa» c'è un avverbio o un inciso non fra virgole, e lasciare passare i titoli delle prove di funzione.

import { test, expect } from '@playwright/test';

const presi = (TITOLI, elenco) => elenco.filter((t) => TITOLI.some((r) => r.test(t)));

test('r1 la regola dei titoli riconosce chi verifica anche con un avverbio o un inciso prima del non sa', async () => {
  const { TITOLI } = await import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href);
  const daPrendere = [
    'chi verifica prima di registrare non sa cosa succede dopo',
    'chi verifica ancora non sa cosa succede dopo',
    'chi verifica di solito non conosce il seguito',
    'il verificatore (prima della critica) non sa come prosegue',
    'chi verifica: non sa cosa succede dopo',
    'non sa cosa succede dopo chi verifica',
    'chi sta verificando non sa cosa succede dopo',
  ];
  const daLasciare = [
    'il modello non conosce il seguito del documento finché non lo chiede',
    'un documento a pagine: il modello non sa come prosegue e chiede la pagina dopo',
    'il lettore non sa come prosegue il testo e chiede la pagina dopo',
    'la prova di lettura: il modello non sa cosa viene dopo nel documento',
    'nel giro di una prova il modello non conosce il seguito del testo',
  ];
  expect(presi(TITOLI, daLasciare), 'titoli di prove di funzione presi per sbaglio').toEqual([]);
  expect(daPrendere.filter((t) => !presi(TITOLI, [t]).length), 'titoli che annunciano il seguito e passano').toEqual([]);
});
