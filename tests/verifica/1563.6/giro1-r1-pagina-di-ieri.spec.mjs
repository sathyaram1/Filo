import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const daHome = { tab: { id: 5, url: 'filo://newtab/' }, url: 'filo://newtab/' };
const togliPagina = (app, id) => app.evaluate((_e, a) => globalThis.SN_HANDLE_MESSAGE({ type: 'filo_coda_togli_pagine', ids: [a.id] }, a.da), { id, da: daHome });
const visita = (app, url, titolo, oreFa) => app.evaluate(async (_e, a) => (await globalThis.SN_IL_FILO.registraVisita({ url: a.url, titolo: a.titolo, ts: new Date(Date.now() - a.oreFa * 3600000).toISOString() })).id, { url, titolo, oreFa });

// Il modello cita la domanda e la risposta sulla cena, non il saluto; la compattazione parte cinque ore dopo.
const compatta = (app) => app.evaluate(async () => {
  const C = globalThis.SN_COMPATTAZIONE;
  const vero = C._dip.chiama;
  let letto = '';
  C._dip.chiama = async ({ messages }) => {
    letto = messages[1].content;
    const pezzi = letto.split(/^(?=\[\d+\] )/m).filter((p) => /^\[\d+\]/.test(p));
    const righe = pezzi.filter((p) => /che si mangia|Una carbonara/.test(p)).map((p) => Number(/^\[(\d+)\]/.exec(p)[1]));
    return JSON.stringify({ ore: [{ testo: '19:00 chiesto cosa mangiare, letta la carbonara', righe }], memorie: [] });
  };
  try { await C.compatta({ incognito: false, motivo: 'prova', forza: true, ora: Date.now() + 5 * 3600000 }); } finally { C._dip.chiama = vero; }
  return { file: `${C._dip.cartella()}/livelli.json`, letto };
});

test('r1 cancellare una pagina del giorno prima non toglie la riga del diario nata dalla ricetta', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao a te!' }, { text: 'Una carbonara.' }]);
  try {
    const ieri = await visita(app, 'https://scarpe.example/offerte', 'Offerte di scarpe', 24);
    await chiedi(page, 'ciao');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Ciao a te!' })).toBeVisible({ timeout: 20000 });
    const ricetta = await visita(app, 'https://ricette.example/carbonara', 'Carbonara', 0);
    await chiedi(page, 'che si mangia stasera?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Una carbonara.' })).toBeVisible({ timeout: 20000 });
    const x = await compatta(app);
    expect(readFileSync(x.file, 'utf8'), x.letto).toContain('letta la carbonara');
    expect((await togliPagina(app, ieri)).ok).toBe(true);
    await app.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
    expect(readFileSync(x.file, 'utf8'), `la riga della ricetta resta. Letto da chi compatta:\n${x.letto}`).toContain('letta la carbonara');
    expect((await togliPagina(app, ricetta)).ok).toBe(true);
    await expect.poll(() => readFileSync(x.file, 'utf8')).not.toContain('letta la carbonara');
  } finally {
    await ripristina(app);
  }
});
