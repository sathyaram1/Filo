// Prova temporanea per #2943: il turno lento rende rossa la prova vecchia, non la nuova. Da cancellare.
import { test, expect } from './fixtures/electron.mjs';
import { existsSync, readFileSync } from 'node:fs';

async function primaScheda(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

async function preparaModello(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const TEMI = ['lisbona', 'ristorante'];
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ texts }) => ({
      vectors: texts.map((t) => { const s = String(t).toLowerCase(); const v = TEMI.map((w) => (s.includes(w) ? 1 : 0)); v.push(0.05); return v; }),
    });
    // Il turno lento: il modello risponde dopo otto secondi.
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => {
      await new Promise((r) => setTimeout(r, 8000));
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'ok', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}

async function semina(app) {
  const chat = [];
  for (let i = 0; i < 12; i++) {
    const scambi = [];
    for (let k = 0; k < 30; k++) scambi.push([`chat ${i} domanda ${k} PAROLA-${i}`, `risposta ${k}`]);
    chat.push({ id: `vecchia-${i}`, oreFa: 24 * 10 + i, scambi });
  }
  await app.evaluate(async (_e, { chat, ora }) => {
    const E = globalThis.SN_FILO_EVENTI; const T = E.TIPI; const ev = [];
    const ts = (oreFa, piu = 0) => new Date(ora - oreFa * 3600000 + piu).toISOString();
    for (const c of chat) {
      ev.push(E.crea(T.CHAT_APERTA, { chat: c.id }, { ts: ts(c.oreFa), dispositivo: 'prova', autore: 'utente' }));
      c.scambi.forEach(([u, f], i) => {
        ev.push(E.crea(T.MESSAGGIO, { chat: c.id, msg: { role: 'user', text: u } }, { ts: ts(c.oreFa, i * 60000 + 1000), dispositivo: 'prova', autore: 'utente' }));
        ev.push(E.crea(T.MESSAGGIO, { chat: c.id, msg: { role: 'filo', text: f } }, { ts: ts(c.oreFa, i * 60000 + 5000), dispositivo: 'prova', autore: 'filo' }));
      });
      ev.push(E.crea(T.CHAT_CHIUSA, { chat: c.id }, { ts: ts(c.oreFa, 3600000), dispositivo: 'prova', autore: 'utente' }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  }, { chat, ora: Date.now() });
}

test('vecchia, turno lento', async ({ app }) => {
  test.setTimeout(90_000);
  await primaScheda(app);
  await preparaModello(app);
  await semina(app);
  await app.evaluate(() => {
    const orig = globalThis.SN_PROVIDER_OPENROUTER.embed;
    globalThis.__embedTesti = [];
    globalThis.SN_PROVIDER_OPENROUTER.embed = async (a) => {
      globalThis.__embedTesti.push({ t: Date.now(), testi: a.texts.slice() });
      await new Promise((r) => setTimeout(r, 1200));
      return orig(a);
    };
  });
  await app.evaluate(() => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'parlami di lisbona', threadHistory: [], chatId: 'scheda-x' }));
  const tCanc = await app.evaluate(async () => { await globalThis.SN_FILO_CHATS.remove('vecchia-0'); return Date.now(); });
  await expect.poll(() => app.evaluate(() => globalThis.SN_RICORDI_FILO.indicizza([], '')), { timeout: 30_000 }).toBeUndefined();
  const altriDopo = await app.evaluate((_e, tCanc) => globalThis.__embedTesti.filter((e) => e.t > tCanc).length, tCanc);
  expect(altriDopo).toBeGreaterThan(0);
});

test('nuova, turno lento', async ({ app }) => {
  test.setTimeout(90_000);
  await primaScheda(app);
  await preparaModello(app);
  await semina(app);
  await app.evaluate(() => {
    const orig = globalThis.SN_PROVIDER_OPENROUTER.embed;
    globalThis.__embedTesti = [];
    globalThis.__cancello = new Promise((r) => { globalThis.__apri = r; });
    globalThis.SN_PROVIDER_OPENROUTER.embed = async (a) => {
      const blocco = a.texts.some((s) => /PAROLA-/.test(s));
      globalThis.__embedTesti.push({ blocco, testi: a.texts.slice() });
      if (blocco) await globalThis.__cancello;
      return orig(a);
    };
    globalThis.__turno = globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'parlami di lisbona', threadHistory: [], chatId: 'scheda-x' });
  });
  await expect.poll(() => app.evaluate(() => globalThis.__embedTesti.filter((e) => e.blocco).length), { timeout: 30_000 }).toBeGreaterThan(0);
  const nCanc = await app.evaluate(async () => {
    await globalThis.SN_FILO_CHATS.remove('vecchia-0');
    const n = globalThis.__embedTesti.length;
    globalThis.__apri();
    return n;
  });
  await app.evaluate(() => globalThis.__turno);
  await expect.poll(() => app.evaluate(() => globalThis.SN_RICORDI_FILO.indicizza([], '')), { timeout: 30_000 }).toBeUndefined();
  const info = await app.evaluate((_e, nCanc) => ({
    f: globalThis.SN_RICORDI_FILO.file(),
    mandatiDopo: globalThis.__embedTesti.slice(nCanc).filter((e) => e.testi.some((s) => /PAROLA-0(?!\d)/.test(s))).length,
    altriDopo: globalThis.__embedTesti.slice(nCanc).filter((e) => e.blocco).length,
  }), nCanc);
  const righe = existsSync(info.f) ? readFileSync(info.f, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)) : [];
  expect(info.altriDopo).toBeGreaterThan(0);
  expect(info.mandatiDopo).toBe(0);
  expect(righe.filter((v) => v.c === 'vecchia-0')).toHaveLength(0);
  expect(righe.filter((v) => v.c === 'vecchia-1').length).toBeGreaterThan(0);
});
