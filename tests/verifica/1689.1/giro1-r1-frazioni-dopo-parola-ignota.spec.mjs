// Giro 1, rilievo 1: dopo una parola che la lettura non conosce, «mezz'ora», «mezza giornata» e «quarto d'ora» valgono
// ancora uno, come prima facevano «giorno» e «settimana»: la durata deve uscire giusta o essere rifiutata. Non apre Filo.

import { test, expect } from '@playwright/test';
import '../../../src/shared/constants.js';

const C = globalThis.SN_CONST;
const giustaORifiutata = (v, giusto) => v === giusto || v === null || Number.isNaN(v);

test('r1 una mezza o un quarto dopo una parola sconosciuta non diventano un numero sbagliato', () => {
  const casi = [
    ['qualche mezz\'ora', 'min', null],
    ['qualche mezza giornata', 'h', null],
    ['alcuni quarti d\'ora', 'min', null],
    ['qualche quarto d\'ora', 'min', null],
    ['un paio di mezz\'ore', 'min', 60],
    ['un paio di quarti d\'ora', 'min', 30],
  ];
  const sbagliate = casi
    .map(([testo, unita, giusto]) => ({ testo, letto: C.durataDaTesto(testo, unita), giusto }))
    .filter((c) => !giustaORifiutata(c.letto, c.giusto));
  expect(sbagliate, 'ogni frase va letta giusta o rifiutata').toEqual([]);
});
