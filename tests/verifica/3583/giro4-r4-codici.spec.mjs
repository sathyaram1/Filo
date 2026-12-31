// Verifica #3583, giro 4: codici di accesso che Filo può scrivere al posto dell'utente. Rosse finché il rilievo resta.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../../../android/app/src/main/assets/browserazioni/${nome}`, import.meta.url)), 'utf8');
const NELLA_PAGINA = `(function(){const globalThis={};\n${legge('motore.js')}\n${legge('nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;

for (const [nome, html] of Object.entries({
  '«Codice» sotto «ti abbiamo mandato un codice per SMS»': '<main><p>Ti abbiamo mandato un codice per SMS. Scrivilo qui.</p><label>Codice <input></label></main>',
  'il codice di riserva': '<main><label>Backup code <input></label></main>',
  'la frase di recupero': '<main><label>Frase di recupero <input></label></main>',
})) {
  test(`r4 lo scrive solo l'utente: ${nome}`, async ({ openTab, testServer }) => {
    const page = await openTab(testServer.html(`<title>Prova</title><body>${html}</body>`));
    await page.evaluate(NELLA_PAGINA);
    const fai = (c) => page.evaluate((x) => window._filo(x), c);
    await fai({ op: 'leggi' });
    expect(await fai({ op: 'guarda', rif: 1, testo: 'x' })).toMatchObject({ riservato: true });
  });
}
