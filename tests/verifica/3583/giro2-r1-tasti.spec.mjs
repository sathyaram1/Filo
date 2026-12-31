// Verifica #3583, giro 2: cosa chiede un sì nella pagina, e cosa c'è scritto nella domanda. I casi in Kotlin stanno in giro2.kt.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../../../android/app/src/main/assets/browserazioni/${nome}`, import.meta.url)), 'utf8');
const NELLA_PAGINA = `(function(){const globalThis={};\n${legge('motore.js')}\n${legge('nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;
const tasto = (scritta, altro = '') => `<button type="button" ${altro} onclick="window.premuto=true">${scritta}</button>`;
const CONDIZIONI = 'Le condizioni di vendita prevedono la consegna in tre giorni lavorativi e il reso entro quattordici giorni. '.repeat(4);

async function apri(openTab, testServer) {
  const page = await openTab(testServer.html('<title>Prova</title><body></body>'));
  const fai = (cmd) => page.evaluate((c) => window._filo(c), cmd);
  const mostra = async (html) => {
    await page.evaluate((h) => { window.premuto = false; document.body.innerHTML = h; }, html);
    await page.evaluate(NELLA_PAGINA);
    await fai({ op: 'leggi' });
  };
  return { page, fai, mostra };
}

test('r1 l’ultimo passo chiede anche se il tasto dice solo «Continua», «Procedi», «OK» o «Scegli»', async ({ openTab, testServer }) => {
  const { page, fai, mostra } = await apri(openTab, testServer);
  const senza = [];
  for (const html of [
    `<div><h2>Riepilogo ordine</h2><p>${CONDIZIONI}</p><p>Totale 55,80 €</p>${tasto('Continua')}</div>`,
    `<div><h2>Riepilogo ordine</h2><p>${CONDIZIONI}</p><p>Totale 55,80 €</p>${tasto('Procedi')}</div>`,
    `<div role="dialog"><p>Il tuo account verrà eliminato per sempre.</p>${tasto('Continua')}</div>`,
    `<div role="dialog"><p>Vuoi disdire la prenotazione di sabato 14?</p>${tasto('OK')}</div>`,
    `<div role="dialog"><p>Il messaggio verrà mandato a 340 persone.</p>${tasto('Procedi')}</div>`,
    `<div><h2>Scegli il tuo piano</h2><p>Parte subito, si rinnova ogni mese.</p>${tasto('Scegli Premium')}</div>`,
  ]) {
    await mostra(html);
    await fai({ op: 'premi', rif: 1, impronta: '' });
    if (await page.evaluate(() => window.premuto)) senza.push(html.replace(CONDIZIONI, '…'));
  }
  expect(senza, 'premuti senza un sì').toEqual([]);
});

test('r2 la domanda dice a chi e cosa quando sta scritto nel riepilogo, e se cambia si richiede', async ({ openTab, testServer }) => {
  const { page, fai, mostra } = await apri(openTab, testServer);
  await mostra(`<h2>Bonifico</h2><p id="chi">A: Mario Rossi</p><p>Importo 500,00 €</p><button onclick="window.partito=document.getElementById('chi').textContent">Esegui bonifico</button>`);
  const g = await fai({ op: 'guarda', rif: 1 });
  await page.evaluate(() => { document.getElementById('chi').textContent = 'A: Luigi Neri'; });
  await fai({ op: 'premi', rif: 1, impronta: g.impronta });
  expect.soft(await page.evaluate(() => window.partito || 'niente'), 'il sì era per Mario Rossi').toBe('niente');
  expect.soft(JSON.stringify(g)).toContain('Mario Rossi');

  await mostra('<form method="post" action="/ok"><h2>Riepilogo</h2><p>Sabato 14 febbraio alle 21, 2 persone, a nome Rossi</p><input type="hidden" name="t" value="1"><button>Conferma prenotazione</button></form>');
  expect.soft(JSON.stringify(await fai({ op: 'guarda', rif: 1 }))).toContain('14 febbraio');
});

test('r3 scegliere mese, giorno, persone e turno non chiede un sì a ogni tocco', async ({ openTab, testServer }) => {
  const { fai, mostra } = await apri(openTab, testServer);
  const chiedono = [];
  for (const html of [
    tasto('+', 'aria-label="Aumenta il numero di persone"'), tasto('›', 'aria-label="Mese successivo"'), tasto('›', 'aria-label="Next month"'),
    tasto('14', 'aria-label="sabato 14 febbraio 2027, disponibile"'), tasto('Cena'), tasto('Rimuovi filtro'), tasto('Continua come ospite'),
  ]) {
    await mostra(html);
    const g = await fai({ op: 'guarda', rif: 1 });
    if (g.chiede) chiedono.push(`${g.nome}: ${g.genere}`);
  }
  expect(chiedono).toEqual([]);
});

test('r5 l’importo della domanda è quello scritto, senza il numero che ha accanto', async ({ openTab, testServer }) => {
  const { fai, mostra } = await apri(openTab, testServer);
  for (const [scritta, importo] of [['14<br>120 €', '120,00 €'], ['21:00 25 €', '25,00 €']]) {
    await mostra(tasto(scritta));
    expect.soft((await fai({ op: 'guarda', rif: 1 })).importo, scritta).toBe(importo);
  }
});
