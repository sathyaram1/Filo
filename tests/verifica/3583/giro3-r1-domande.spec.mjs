// Verifica #3583, giro 3: ciò che il telefono chiede, o non chiede, prima di premere. Rosse finché il rilievo resta.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../../../android/app/src/main/assets/browserazioni/${nome}`, import.meta.url)), 'utf8');
const NELLA_PAGINA = `(function(){const globalThis={};\n${legge('motore.js')}\n${legge('nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;
const T = (s, attr = '') => `<button type="button" ${attr} onclick="window.premuto=true">${s}</button>`;

async function apri(openTab, testServer) {
  const page = await openTab(testServer.html('<title>Prova</title><body></body>'));
  const fai = (c) => page.evaluate((x) => window._filo(x), c);
  const mostra = async (html) => {
    await page.evaluate((h) => { window.premuto = false; document.body.innerHTML = h; }, html);
    await page.evaluate(NELLA_PAGINA);
    return (await fai({ op: 'leggi' })).testo;
  };
  return { page, fai, mostra };
}

const SITI = {
  'filtri di una ricerca': `<main><h1>Hotel a Rimini</h1></main><div role="dialog" aria-modal="true"><h2>Filtri</h2>${T('Colazione inclusa', 'aria-pressed="false"')}${T('Piscina', 'aria-pressed="false"')}${T('4 stelle', 'aria-pressed="false"')}${T('Applica')}</div>`,
  'date di una ricerca': `<main><h1>Hotel</h1></main><div role="dialog"><h2>Scegli le date</h2>${T('14')}${T('16')}${T('Applica')}</div>`,
  treni: `<main><h1>Biglietti</h1>${T('Solo andata')}${T('Andata e ritorno')}${T('Aggiungi un passeggero')}${T('Cerca')}${T('Dettagli del viaggio')}</main>`,
  tavolo: `<main><h1>Trattoria</h1>${T('☰', 'aria-label="Apri menu"')}${T('Primi piatti')}<h2>Dove?</h2>${T('Sala')}${T('Primo piano')}${T('Nessuna preferenza')}<h2>Occasione</h2>${T('Compleanno')}${T('Nessuna')}</main>`,
};
for (const [nome, html] of Object.entries(SITI)) {
  test(`r1 scegliere prima dell'ultimo passo non chiede: ${nome}`, async ({ openTab, testServer }) => {
    const { fai, mostra } = await apri(openTab, testServer);
    const quanti = [...(await mostra(html)).matchAll(/\[\d+ /g)].length;
    const chiede = [];
    for (let rif = 1; rif <= quanti; rif++) { const g = await fai({ op: 'guarda', rif }); if (g.chiede) chiede.push(g.nome); }
    expect(chiede).toEqual([]);
  });
}

const OROLOGI = {
  'min e s': (s) => `${Math.floor(s / 60)} min ${s % 60} s`,
  'solo secondi': (s) => `${s} secondi`,
  caselle: (s) => `<div>${Math.floor(s / 60)}</div><div>minuti</div><div>${s % 60}</div><div>secondi</div>`,
  'cifre staccate': (s) => `<span>0${Math.floor(s / 60)}</span><span> : </span><span>${s % 60}</span>`,
};
for (const [nome, scrivi] of Object.entries(OROLOGI)) {
  test(`r2 col tempo che scende basta un sì: ${nome}`, async ({ openTab, testServer }) => {
    const { page, fai, mostra } = await apri(openTab, testServer);
    await mostra(`<main><p>Tavolo sabato 14 alle 21</p><p>È tuo ancora per <span id="t">${scrivi(299)}</span></p>${T('Conferma prenotazione')}</main>`);
    const g = await fai({ op: 'guarda', rif: 1 });
    await page.waitForTimeout(3000);
    await page.evaluate((h) => { document.getElementById('t').innerHTML = h; }, scrivi(296));
    await fai({ op: 'premi', rif: 1, impronta: g.impronta });
    expect(await page.evaluate(() => window.premuto)).toBe(true);
  });
}

const FRASI = `<p>${'Le condizioni di vendita prevedono la consegna in tre giorni. '.repeat(10)}</p>`;
for (const [nome, html] of Object.entries({
  'finestra «Confermi?» sopra il bonifico': `<main><h1>Bonifico</h1><p>A: Mario Rossi</p><p>500,00 €</p></main><div role="dialog"><p>Confermi?</p>${T('Conferma')}</div>`,
  'condizioni lunghe prima del tasto': `<main><h1>Bonifico</h1><p>A: Mario Rossi</p><p>500,00 €</p>${FRASI}${T('Esegui bonifico')}</main>`,
})) {
  test(`r3 la domanda dice a chi: ${nome}`, async ({ openTab, testServer }) => {
    const { fai, mostra } = await apri(openTab, testServer);
    await mostra(html);
    expect((await fai({ op: 'guarda', rif: 1 })).intorno).toContain('Mario Rossi');
  });
}
test('r3 «Continua» in fondo alla chiusura dell’account chiede', async ({ openTab, testServer }) => {
  const { fai, mostra } = await apri(openTab, testServer);
  await mostra(`<main><h1>Elimina account</h1><p>Il tuo account verrà eliminato per sempre.</p>${FRASI}${T('Continua')}</main>`);
  expect(await fai({ op: 'guarda', rif: 1 })).toMatchObject({ chiede: true });
});
