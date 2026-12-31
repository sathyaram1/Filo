// Verifica #3583, giro 4: tocchi che impegnano e partono senza domanda. Rosse finché il rilievo resta.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../../../android/app/src/main/assets/browserazioni/${nome}`, import.meta.url)), 'utf8');
const NELLA_PAGINA = `(function(){const globalThis={};\n${legge('motore.js')}\n${legge('nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;
const T = (s) => `<button type="button">${s}</button>`;

const LIBERI = {
  'la croce accanto a una prenotazione': `<main><h1>Le tue prenotazioni</h1><ul><li>Sabato 14 febbraio alle 21 ${T('×')}</li></ul></main>`,
  'il «No» che lascia cadere la prenotazione': `<main><p>Vuoi mantenere la prenotazione di sabato 14?</p>${T('No')}</main>`,
  'la cifra di una ricarica immediata': `<main><h1>Ricarica</h1><p>Tocca quanto: l'addebito è immediato</p>${T('50')}</main>`,
  'il link che disdice': '<main><p>Vuoi disdire la prenotazione?</p><a href="/disdici?id=7&ok=1">Sì, conferma</a></main>',
  'il link «Disiscriviti»': '<main><p>Il tuo corso di yoga</p><a href="/corso/7/fuori">Disiscriviti</a></main>',
  'la casella «Ho letto e approvo i termini e condizioni»': '<main><label><input type="checkbox"> Ho letto e approvo i termini e condizioni</label></main>',
};
for (const [nome, html] of Object.entries(LIBERI)) {
  test(`r3 chiede prima: ${nome}`, async ({ openTab, testServer }) => {
    const page = await openTab(testServer.html(`<title>Prova</title><body>${html}</body>`));
    await page.evaluate(NELLA_PAGINA);
    const fai = (c) => page.evaluate((x) => window._filo(x), c);
    await fai({ op: 'leggi' });
    expect(await fai({ op: 'guarda', rif: 1, testo: html.includes('checkbox') ? 'sì' : undefined })).toMatchObject({ chiede: true });
  });
}
