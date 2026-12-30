import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';

const daHome = { tab: { id: 5, url: 'filo://newtab/' }, url: 'filo://newtab/' };
const togliPagina = (app, id) => app.evaluate((_e, a) => globalThis.SN_HANDLE_MESSAGE({ type: 'filo_coda_togli_pagine', ids: [a.id] }, a.da), { id, da: daHome });

test('r1 cancellare una pagina del giorno prima non toglie la riga del diario nata dalla ricetta', async ({ app }, info) => {
  const x = await app.evaluate(async () => {
    const F = globalThis.SN_IL_FILO;
    const Ch = globalThis.SN_FILO_CHATS;
    const C = globalThis.SN_COMPATTAZIONE;
    const t0 = Date.now() - 5 * 3600000;
    const iso = (t) => new Date(t).toISOString();
    const ieri = await F.registraVisita({ url: 'https://scarpe.example/offerte', titolo: 'Offerte di scarpe', ts: iso(t0 - 24 * 3600000) });
    await Ch.append('cena', { role: 'user', text: 'ciao', ts: iso(t0) });
    await Ch.append('cena', { role: 'filo', text: 'Ciao!', ts: iso(t0 + 1000) });
    const ricetta = await F.registraVisita({ url: 'https://ricette.example/carbonara', titolo: 'Carbonara', ts: iso(t0 + 10 * 60000) });
    await Ch.append('cena', { role: 'user', text: 'che si mangia stasera?', ts: iso(t0 + 20 * 60000) });
    await Ch.append('cena', { role: 'filo', text: 'Una carbonara.', ts: iso(t0 + 21 * 60000) });
    const vero = C._dip.chiama;
    let letto = '';
    // Il modello cita la domanda e la risposta, non il saluto.
    C._dip.chiama = async ({ messages }) => {
      letto = messages[1].content;
      const righe = [...letto.matchAll(/^\[(\d+)\] (.*)$/gm)].filter((m) => /mangia|Una carbonara/.test(m[2])).map((m) => Number(m[1]));
      return JSON.stringify({ ore: [{ testo: '19:00 chiesto cosa mangiare, letta la carbonara', righe }], memorie: [] });
    };
    try { await C.compatta({ incognito: false, motivo: 'prova', forza: true }); } finally { C._dip.chiama = vero; }
    const [riga] = (await C.righe(false)).ore;
    return { ieri: ieri.id, ricetta: ricetta.id, file: `${C._dip.cartella()}/livelli.json`, letto, fonti: riga.fonti };
  });
  await info.attach('letto', { body: `${x.letto}\n\nieri ${x.ieri} ricetta ${x.ricetta}\nfonti ${JSON.stringify(x.fonti)}` });
  console.log(x.letto, JSON.stringify({ ...x, letto: 0 }));
  expect(readFileSync(x.file, 'utf8')).toContain('letta la carbonara');
  expect((await togliPagina(app, x.ieri)).ok).toBe(true);
  await app.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  expect(readFileSync(x.file, 'utf8'), 'la riga della ricetta resta').toContain('letta la carbonara');
  expect((await togliPagina(app, x.ricetta)).ok).toBe(true);
  await expect.poll(() => readFileSync(x.file, 'utf8')).not.toContain('letta la carbonara');
});
