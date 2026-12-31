// Verifica #3583, giro 4: cosa dice la domanda prima dell'ultimo tasto, e cosa parte senza domanda. Rosse finché il rilievo
// resta. La prova di r1 sta in giro4-r1-riga.kt.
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
    const letto = (await fai({ op: 'leggi' })).testo;
    return Math.max(0, ...[...letto.matchAll(/\[(\d+) /g)].map((m) => Number(m[1])));
  };
  return { page, fai, mostra };
}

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
    const { page, fai, mostra } = await apri(openTab, testServer);
    const prenota = await mostra(html());
    const g = await fai({ op: 'guarda', rif: prenota });
    expect(g).toMatchObject({ nome: 'Prenota', chiede: true });
    // Mentre la domanda aspetta, il sito passa alle 20:00.
    await page.evaluate((h) => {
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
    const { fai, mostra } = await apri(openTab, testServer);
    await mostra(html);
    expect(await fai({ op: 'guarda', rif: 1, testo: html.includes('checkbox') ? 'sì' : undefined })).toMatchObject({ chiede: true });
  });
}

for (const [nome, html] of Object.entries({
  '«Codice» sotto «ti abbiamo mandato un codice per SMS»': '<main><p>Ti abbiamo mandato un codice per SMS. Scrivilo qui.</p><label>Codice <input></label></main>',
  'il codice di riserva': '<main><label>Backup code <input></label></main>',
  'la frase di recupero': '<main><label>Frase di recupero <input></label></main>',
  'il nome sulla carta': '<form method="post"><label>Numero carta <input></label><label>Nome sulla carta <input autocomplete="cc-name"></label><button>Paga</button></form>',
})) {
  test(`r4 lo scrive solo l'utente: ${nome}`, async ({ openTab, testServer }) => {
    const { page, fai, mostra } = await apri(openTab, testServer);
    await mostra(html);
    const rif = await page.evaluate(() => document.querySelectorAll('input').length);
    expect(await fai({ op: 'guarda', rif, testo: 'x' })).toMatchObject({ riservato: true });
  });
}
