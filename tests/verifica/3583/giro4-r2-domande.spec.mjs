// Verifica #3583, giro 4: la domanda prima di «Prenota» dice cosa si è scelto coi tasti. Rosse finché il rilievo resta.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const legge = (nome) => readFileSync(fileURLToPath(new URL(`../../../android/app/src/main/assets/browserazioni/${nome}`, import.meta.url)), 'utf8');
const NELLA_PAGINA = `(function(){const globalThis={};\n${legge('motore.js')}\n${legge('nella_pagina.js')}\nwindow._filo=(c)=>esegui(c)})()`;
const T = (s, attr = '') => `<button type="button" ${attr} onclick="window.premuto=true">${s}</button>`;

// Le scelte di una prenotazione fatte coi tasti, e «Prenota» in fondo. Il segno di ciò che è scelto lo dà la pagina.
const gruppo = (nome, voci, scelta, ruolo, segno) => `<h2>${nome}</h2><div>${voci.map((v) => (ruolo
  ? `<div role="${ruolo}" tabindex="0" ${segno}="${v === scelta}">${v}</div>` : T(v, `${segno}="${v === scelta}"`))).join('')}</div>`;
const tavolo = (ruolo, segno, ora = '21:00') => `<main><h1>Trattoria da Emma</h1>${gruppo('Persone', ['1', '2', '4'], '2', ruolo, segno)}${gruppo('Giorno', ['13', '14', '15'], '14', ruolo, segno)}${gruppo('Orario', ['20:00', '21:00'], ora, ruolo, segno)}${T('Prenota')}</main>`;
const SCELTE = {
  'tasti accesi': (ora) => tavolo('', 'aria-pressed', ora),
  'opzioni disegnate dal sito': (ora) => tavolo('radio', 'aria-checked', ora),
  'tendine disegnate dal sito': (ora = '21:00') => `<main><h1>Trattoria da Emma</h1>${T('2 persone', 'role="combobox" aria-haspopup="listbox" aria-label="Persone"')}${T(ora, 'role="combobox" aria-haspopup="listbox" aria-label="Orario"')}${T('Prenota')}</main>`,
};
for (const [nome, html] of Object.entries(SCELTE)) {
  test(`r2 la domanda dice cosa si è scelto, e il sì non vale per un'altra scelta: ${nome}`, async ({ openTab, testServer }) => {
    const page = await openTab(testServer.html(`<title>Prova</title><body>${html()}</body>`));
    await page.evaluate(NELLA_PAGINA);
    const fai = (c) => page.evaluate((x) => window._filo(x), c);
    const letto = (await fai({ op: 'leggi' })).testo;
    const prenota = Math.max(...[...letto.matchAll(/\[(\d+) /g)].map((m) => Number(m[1])));
    const g = await fai({ op: 'guarda', rif: prenota });
    expect(g).toMatchObject({ nome: 'Prenota', chiede: true });
    // Mentre la domanda aspetta, il sito passa alle 20:00.
    await page.evaluate((h) => {
      window.premuto = false;
      const nuovo = document.createElement('div');
      nuovo.innerHTML = h;
      const [ora, prima] = [nuovo, document].map((d) => [...d.querySelectorAll('main *')]);
      prima.forEach((x, i) => { for (const a of ['aria-pressed', 'aria-checked']) if (ora[i].hasAttribute(a)) x.setAttribute(a, ora[i].getAttribute(a)); if (!x.children.length) x.textContent = ora[i].textContent; });
    }, html('20:00'));
    await fai({ op: 'premi', rif: prenota, impronta: g.impronta });
    const premuto = await page.evaluate(() => window.premuto);
    const detto = `${JSON.stringify(g.valori)} ${g.intorno}`;
    expect({ detto: /21:00/.test(detto) && !/20:00/.test(detto), premuto }).toEqual({ detto: true, premuto: false });
  });
}
