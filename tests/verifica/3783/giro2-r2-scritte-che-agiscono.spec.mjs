// #3783 giro 2 — una scritta che comincia come una innocua ma toglie una regola o cambia ciò che vedono gli altri chiede;
// un contatore fra parentesi scritto con il punto o la «k» non è un altro pulsante.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

createRequire(import.meta.url)('../../../src/shared/agirePagina.js');
const A = globalThis.SN_AGIRE_PAGINA;
const url = 'https://portale.example/impostazioni';
const costo = (testo) => A.classifica({ tag: 'button', testo, url }).costo;

test('r2 togliere una regola o cambiare ciò che vedono gli altri chiede', () => {
  const scritte = ['Cancella il filtro antispam', 'Rimuovi filtro famiglia', 'Nascondi il mio profilo', 'Nascondi annuncio', 'Torna online'];
  expect(scritte.filter((s) => costo(s) < 2)).toEqual([]);
  expect(['Azzera filtri', 'Cancella tutti i filtri', 'Nascondi dettagli', 'Torna indietro', 'Torna alla lista'].filter((s) => costo(s) > 0)).toEqual([]);
});

test('r3 un contatore fra parentesi che scorre resta lo stesso pulsante', () => {
  const firma = (testo) => A.impronta({ tag: 'button', testo, url }, { genere: 'invio' });
  const diversi = [['Condividi (1.234)', 'Condividi (1.235)'], ['Mi piace (1,2k)', 'Mi piace (1,3k)'], ['Rispondi (99)', 'Rispondi (99+)']]
    .filter(([a, b]) => !A.stessaImpronta(firma(a), firma(b)));
  expect(diversi).toEqual([]);
});
