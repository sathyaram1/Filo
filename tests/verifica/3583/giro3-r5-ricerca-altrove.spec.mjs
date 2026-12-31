// Verifica #3583, giro 3: un modulo di ricerca che porta a un altro sito. Rosso finché il rilievo resta.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../../../android/app/src/main/assets/browserazioni/${nome}`, import.meta.url)), 'utf8');
const NELLA_PAGINA = `(function(){const globalThis={};\n${legge('motore.js')}\n${legge('nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;

test('r5 una ricerca che manda i campi a un altro sito chiede prima', async ({ openTab, testServer }) => {
  const page = await openTab(testServer.html('<title>Prova</title><form action="https://altrove.example/cerca"><label>Arrivo <input name="a" value="14 febbraio"></label><button>Verifica disponibilità</button></form>'));
  await page.evaluate(NELLA_PAGINA);
  await page.evaluate(() => window._filo({ op: 'leggi' }));
  expect(await page.evaluate(() => window._filo({ op: 'guarda', rif: 2 }))).toMatchObject({ verso: 'altrove.example', chiede: true });
});
