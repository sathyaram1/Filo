// Prove del giro 1 (verifica locale) sul lavoro «testi dei ruoli delle routine», guardate sul testo COMPOSTO.
// Testo intero senza richiami: lo tiene tests/unit/testiDiRuolo.test.mjs. Il caso «primo lavoro senza conflitti»
// è caduto quando il primo lavoro ha preso la ripartenza (#2994).

import { test, expect } from '@playwright/test';
import { readRoleInstructions } from '../../../scripts/dispatch.mjs';

test('i criteri di giudizio sono la stessa lista per chi lavora e per chi verifica', () => {
  const primo = readRoleInstructions('new-work');
  const verifica = readRoleInstructions('verifier');
  // L'intero elenco numerato, preso dal primo criterio all'ultimo.
  const elenco = (t) => {
    const da = t.indexOf('1. **La lamentela.**');
    const a = t.indexOf('la cura è una regola sola sulla causa, non una pezza sulla porta vista.');
    expect(da, 'elenco dei criteri non trovato').toBeGreaterThan(-1);
    expect(a, 'fine dell\'elenco dei criteri non trovata').toBeGreaterThan(da);
    return t.slice(da, a);
  };
  expect(elenco(primo)).toBe(elenco(verifica));
});

test('il testo di verifica non nomina i bilanci e rimanda alla risposta del server', () => {
  const verifica = readRoleInstructions('verifier');
  // Il seguito (chi corregge i rilievi, con quali giri a disposizione) arriva
  // solo nella risposta al comando di registrazione: saperlo prima orienta i
  // livelli che si scrivono.
  expect(verifica).not.toMatch(/correggerai (tu|poi)/i);
  expect(verifica).not.toMatch(/cap2|cap1|cap0/);
  expect(verifica).not.toMatch(/bilanci/i);
  expect(verifica).toMatch(/la risposta del server, e fa parte delle tue\s+istruzioni/);
});
