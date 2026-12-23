// #2363.1 — chiesto un parere sulla home, l'assistente riceve la foto e non solo la descrizione; il messaggio dopo non la
// porta più, e su disco non va. Con un modello che non legge immagini, un sito o l'interruttore spento resta la
// descrizione. I modelli sono finti, la cattura è vera.

import { test, expect } from './fixtures/electron.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { home, chiedi } from './helpers/chatFinta.mjs';

const vedi = (id, finestra = 'Filo') => ({ toolCalls: [{ id, name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra }) }] });
const DESCRITTA = 'HOME-DESCRITTA: griglia a destra.';

// Il modello che descrive e quello della chat. `rifiuta`: quello della chat dice no a ogni richiesta con un'immagine.
async function modelli(app, giri, { chat = 'gemma', rifiuta = false, spenta = false } = {}) {
  await app.evaluate(async (_e, { giri: g, chat: nick, rifiuta: no, spenta: off, descritta }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: nick, [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      ...(off ? { schermo: { fotoAllAssistente: false } } : {}),
    });
    const foto = (messages) => (messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((p) => p && p.type === 'image_url').map((p) => p.image_url.url);
    globalThis.__fa = { chat: [], descritte: [], rifiuti: 0, tempi: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const f = foto(messages);
      if (f.length) globalThis.__fa.descritte.push(f[0]);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: f.length ? descritta : '{}' };
    };
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const f = foto(messages);
      if (no && f.length) {
        globalThis.__fa.rifiuti += 1;
        throw Object.assign(new Error('OpenRouter 404: {"error":{"message":"No endpoints found that support image input","code":404}}'), { status: 404, model: attempts[0].model });
      }
      globalThis.__fa.chat.push({ foto: f, ruoli: messages.map((m) => m.role), json: JSON.stringify(messages) });
      globalThis.__fa.tempi.push(Date.now());
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      const text = giro.text || '';
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: calls, reasoningDetails: [],
        finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, { giri, chat, rifiuta, spenta, descritta: DESCRITTA });
}

const visto = (app) => app.evaluate(() => globalThis.__fa);
const risposta = (page, testo) => expect(page.locator('.dash-bubble-filo', { hasText: testo })).toBeVisible({ timeout: 30_000 });

function fileSotto(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    let s;
    try { s = statSync(p); } catch (_) { return []; }
    if (s.isDirectory()) return fileSotto(p);
    return s.isFile() && s.size < 50 * 1024 * 1024 ? [p] : [];
  });
}

test('chiesto un parere sulla home, l\'assistente riceve la foto vera in tutti i giri di quella risposta, e il messaggio dopo no', async ({ app }) => {
  test.setTimeout(120_000);
  await modelli(app, [vedi('v1'), vedi('v2'), { text: 'PARERE-UNO' }, { text: 'PARERE-DUE' }]);
  const page = await home(app);
  await chiedi(page, 'che ne pensi di come è fatta la home?');
  await risposta(page, 'PARERE-UNO');
  let r = await visto(app);
  expect(r.chat.map((c) => c.foto.length)).toEqual([0, 1, 2]);
  // La stessa foto letta da chi descrive, che c'è ancora: sono gli occhi in più, non al posto suo.
  expect(r.chat[1].foto[0]).toBe(r.descritte[0]);
  expect(r.chat[2].foto).toEqual(r.descritte);
  expect(r.chat[1].json).toContain(DESCRITTA);
  expect(r.chat[1].ruoli.slice(-2)).toEqual(['tool', 'user']);
  // Il secondo giro comincia uguale al primo: il prefisso in cache regge.
  expect(r.chat[2].json.startsWith(r.chat[1].json.slice(0, -1))).toBe(true);

  await chiedi(page, 'e i colori?');
  await risposta(page, 'PARERE-DUE');
  r = await visto(app);
  expect(r.chat[3].foto).toEqual([]);
  expect(r.chat[3].json).toContain(DESCRITTA);

  // La scheda non mostra niente in più, e l'immagine non finisce in nessun file.
  expect(await page.evaluate(() => document.body.textContent)).not.toContain('Da Filo, non dall\'utente');
  await page.waitForTimeout(1500);
  const dati = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const pezzi = r.descritte.map((d) => d.slice(400, 480));
  let cronologia = false;
  for (const f of fileSotto(dati)) {
    const testo = readFileSync(f).toString('latin1');
    if (testo.includes('"fotoGuardate":')) cronologia = true;
    for (const p of pezzi) expect(testo.includes(p), `${f} contiene l'immagine`).toBe(false);
  }
  expect(cronologia, 'la Cronologia AI dice quante foto erano').toBe(true);
});

test('un modello che si sa di solo testo non riceve la foto: resta la descrizione, senza un tentativo a vuoto', async ({ app }) => {
  test.setTimeout(90_000);
  await modelli(app, [vedi('v1'), { text: 'PARERE-CIECO' }], { chat: 'deepseek-flash', rifiuta: true });
  const page = await home(app);
  await chiedi(page, 'com\'è la home?');
  await risposta(page, 'PARERE-CIECO');
  const r = await visto(app);
  expect(r.rifiuti).toBe(0);
  expect(r.descritte).toHaveLength(1);
  expect(r.chat[1].json).toContain(DESCRITTA);
});

test('un modello che rifiuta l\'immagine risponde lo stesso con la descrizione, e al messaggio dopo non ci riprova', async ({ app }) => {
  test.setTimeout(120_000);
  await modelli(app, [vedi('v1'), { text: 'PARERE-UNO' }, vedi('v2'), { text: 'PARERE-DUE' }], { rifiuta: true });
  const page = await home(app);
  await chiedi(page, 'com\'è la home?');
  await risposta(page, 'PARERE-UNO');
  let r = await visto(app);
  expect(r.rifiuti).toBe(1);
  expect(r.chat[1].foto).toEqual([]);
  expect(r.chat[1].json).toContain(DESCRITTA);
  await chiedi(page, 'riguardala');
  await risposta(page, 'PARERE-DUE');
  r = await visto(app);
  expect(r.rifiuti).toBe(1);
  expect(r.descritte).toHaveLength(2);
});

test('di un sito aperto in Filo l\'assistente legge solo la descrizione', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await openTab(testServer.html('<title>Ricetta della pasta</title><body style="background:#12ab34;height:100vh">pasta</body>'));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
  });
  await modelli(app, [vedi('v1', 'Ricetta della pasta'), { text: 'PARERE-SITO' }]);
  const page = await home(app);
  await chiedi(page, 'com\'è la pagina della ricetta?');
  await risposta(page, 'PARERE-SITO');
  const r = await visto(app);
  expect(r.descritte).toHaveLength(1);
  expect(r.chat[1].foto).toEqual([]);
  expect(r.chat[1].json).toContain(DESCRITTA);
});

test('spenta dalle Preferenze, resta la descrizione; la voce si legge nei due temi e la chat la riaccende', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#schermoFotoAssistente');
  await expect(casella).toBeChecked();
  const leggi = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schermo);
  await casella.uncheck();
  await expect.poll(leggi, { timeout: 10_000 }).toEqual({ guarda: false, fotoAllAssistente: false });
  await casella.check();
  await expect.poll(leggi, { timeout: 10_000 }).toEqual({ guarda: false, fotoAllAssistente: true });
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } },
      { tab: { url: 'filo://preferences/' }, url: 'filo://preferences/' }), tema);
    await pref.waitForTimeout(500);
    await pref.locator('#sec-schermo').scrollIntoViewIfNeeded();
    await pref.locator('#sec-schermo').screenshot({ path: `tests/.shots/foto-all-assistente-${tema}.png` });
  }
  await casella.uncheck();
  await expect.poll(async () => (await leggi()).fotoAllAssistente, { timeout: 10_000 }).toBe(false);

  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
  });
  await modelli(app, [
    vedi('v1'), { text: 'PARERE-SPENTA' },
    { toolCalls: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'foto_assistente', valore: true }) }] },
    { text: 'RIACCESA' },
  ], { spenta: true });
  const page = await home(app);
  await chiedi(page, 'com\'è la home?');
  await risposta(page, 'PARERE-SPENTA');
  const r = await visto(app);
  expect(r.chat[1].foto).toEqual([]);
  expect(r.chat[1].json).toContain(DESCRITTA);
  await chiedi(page, 'guarda anche tu la foto, d\'ora in poi');
  await risposta(page, 'RIACCESA');
  expect((await leggi()).fotoAllAssistente).toBe(true);
  await expect(casella).toBeChecked({ timeout: 10_000 });
});

test('la foto non allunga l\'attesa di Filo: lo stesso sguardo con e senza', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const giro = async (chat, testo) => {
    await modelli(app, [vedi('v1'), { text: testo }], { chat });
    await chiedi(page, 'com\'è la home?');
    await risposta(page, testo);
    const { tempi } = await visto(app);
    return tempi[1] - tempi[0];
  };
  // Il primo giro scalda (il listino dei modelli, se la rete non c'è, si aspetta una volta sola).
  await giro('gemma', 'SCALDO');
  const senza = await giro('deepseek-flash', 'SENZA');
  const con = await giro('gemma', 'CON');
  console.log(`[2363.1] dallo sguardo al giro dopo: ${con} ms con la foto, ${senza} ms senza (modelli finti)`);
  expect(con - senza).toBeLessThan(1_000);
});
