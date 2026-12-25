// #1563.9 giro 1: dalla home vera, il primo messaggio dopo nove giorni di silenzio. Le pagine che la richiesta porta al
// modello e quelle legate alla riga del diario nata da quel messaggio devono essere le stesse; tolte dal filo col menu.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';

// Nove giorni fa due messaggi, il primo già nel diario; poi solo pagine, a cavallo del limite dei giorni della chat.
const prepara = (app) => app.evaluate(async () => {
  const C = globalThis.SN_COMPATTAZIONE;
  const FC = globalThis.SN_FILO_CONTESTO;
  const Filo = globalThis.SN_IL_FILO;
  const Chats = globalThis.SN_FILO_CHATS;
  const MIN = 60000;
  const ORA = 60 * MIN;
  const G = 24 * ORA;
  const iso = (t) => new Date(t).toISOString();
  C._dip.chiama = async ({ messages }) => JSON.stringify({
    ore: [...messages[1].content.matchAll(/^\[(\d+)\] \[[^\]]*\] Utente: (.*)$/gm)].map((m) => ({ testo: `10:00 ${m[2]}`, righe: [Number(m[1])] })),
    memorie: [],
  });
  const ora = Date.now();
  const { giorni } = FC.tetti(null, null);
  const limite = FC.taglio(ora, giorni);
  const zero = ora - (giorni + 6) * G;
  for (const [testo, t] of [['parlato dei gatti', zero - 5 * ORA], ['parlato dei cani', zero]]) {
    await Chats.append('zoo1', { role: 'user', text: testo, ts: iso(t) });
    await Chats.append('zoo1', { role: 'filo', text: `Risposta: ${testo}.`, ts: iso(t + 1000) });
  }
  await C.compatta({ incognito: false, ora: zero + MIN, forza: true });
  const visita = async (nome, t) => (await Filo.registraVisita({ url: `https://${nome}.example/`, titolo: `Pagina ${nome}`, ts: iso(t) })).id;
  return {
    file: `${C._dip.cartella()}/livelli.json`,
    righe: (await C.righe(false)).ore.map((r) => r.testo),
    pagine: {
      antica: await visita('antica', limite - 2 * G),
      appenafuori: await visita('appenafuori', limite - 20 * MIN),
      appenadentro: await visita('appenadentro', limite + 20 * MIN),
      vicina: await visita('vicina', ora - 5 * MIN),
    },
  };
});
const compattaPiuTardi = (app) => app.evaluate(async () => {
  const C = globalThis.SN_COMPATTAZIONE;
  await C.compatta({ incognito: false, ora: Date.now() + 5 * 3600000, forza: true });
  return (await C.righe(false)).ore.map((r) => ({ testo: r.testo, fonti: r.fonti }));
});
const togliPagina = async (app, id) => {
  const r = await app.evaluate((_e, id) => globalThis.SN_HANDLE_MESSAGE({ type: 'filo_coda_togli_pagine', ids: [id] }, { tab: { id: 5, url: 'filo://newtab/' }, url: 'filo://newtab/' }), id);
  expect(r && r.ok).toBe(true);
};

test('dopo giorni di silenzio la riga del diario è legata alle pagine che la richiesta portava, e a nessun\'altra', async ({ app }) => {
  const page = await home(app);
  const { file, righe, pagine } = await prepara(app);
  expect(righe).toEqual(['10:00 parlato dei gatti']);
  await modelloFinto(app, [{ text: 'Una carbonara.' }]);
  try {
    await chiedi(page, 'che si mangia stasera?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Una carbonara.' })).toBeVisible({ timeout: 20000 });
    const richiesta = JSON.stringify((await chiamateAlModello(app))[0].at(-1));
    const lette = Object.keys(pagine).filter((n) => richiesta.includes(`Pagina ${n}`));
    expect(lette).toEqual(['appenadentro', 'vicina']);

    const ore = await compattaPiuTardi(app);
    const cena = ore.find((r) => r.testo.includes('che si mangia'));
    expect(Object.keys(pagine).filter((n) => cena.fonti.includes(pagine[n]))).toEqual(lette);
    const altre = ore.filter((r) => r !== cena).flatMap((r) => r.fonti);
    expect(Object.keys(pagine).filter((n) => altre.includes(pagine[n]))).toEqual([]);

    await togliPagina(app, pagine.antica);
    await togliPagina(app, pagine.appenafuori);
    await app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false));
    expect(readFileSync(file, 'utf8')).toContain('che si mangia');
    await togliPagina(app, pagine.appenadentro);
    await expect.poll(() => readFileSync(file, 'utf8'), { timeout: 10000 }).not.toContain('che si mangia');
    expect(readFileSync(file, 'utf8')).toContain('parlato dei cani');
    expect(readFileSync(file, 'utf8')).toContain('parlato dei gatti');
  } finally {
    await ripristina(app);
  }
});
