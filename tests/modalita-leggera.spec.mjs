// #3148 § 6 — la modalità leggera vista da chi usa Filo: al 92% (o col freno comune) la chat parte col modello del
// profilo leggero e la spiegazione preparata da sola aspetta il clic; dopo l'azzeramento torna il normale senza
// riavvio; con la chiave propria non cambia niente. Server e OpenRouter finti come in limite-ingresso-libero.spec.mjs.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PERSONAL_KEY = 'sk-or-v1-test-personal';
const OWN_KEY = 'sk-or-v1-test-mia';
const OPUS = 'anthropic/claude-opus-4.8';
const HAIKU = 'anthropic/claude-haiku-4.5';

let server;
let base = '';
const seen = { completions: [] };
let restoSettimana = 8;
let freno = false;

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1', FILO_TEST_RICONTROLLO_MS: '2000' } });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletState') {
        const fino = freno ? new Date(Date.now() + 5 * 86400_000).toISOString() : null;
        return json(res, 200, { result: { configured: true, sogliaLeggera: 90, frenoComune: { acceso: freno, fino }, posto: 'si', hasWallet: true, pseudonym: 'abcdef0123456789' } });
      }
      if (url === '/walletRedeem') return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: 'abcdef0123456789' } });
      if (url === '/api/v1/key') {
        if (bearer !== PERSONAL_KEY) return json(res, 401, { error: { message: 'User not found.' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: restoSettimana, limit_reset: 'weekly', usage: 3 } });
      }
      if (url === '/api/v1/chat/completions') {
        const testo = JSON.stringify(body.messages || []);
        if (testo.includes('preparare la dashboard')) { req.socket.destroy(); return; }
        seen.completions.push({ key: bearer, model: body.model, testo });
        if (bearer !== PERSONAL_KEY && bearer !== OWN_KEY) return json(res, 401, { error: { message: 'User not found.', code: 401 } });
        if (body.stream !== true) {
          return json(res, 200, { id: 'gen-1', provider: 'Fake', model: body.model, choices: [{ message: { content: 'RISPOSTA-OK spiegata.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', model: body.model, choices: [{ delta: { content: 'RISPOSTA-OK dalla chat.' } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      if (url === '/api/v1/generation') return json(res, 404, { error: { message: 'not yet' } });
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  delete process.env.FILO_IDENTITY_ENDPOINT;
  delete process.env.FILO_SECURE_TOKEN_ENDPOINT;
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => {
  seen.completions = [];
  restoSettimana = 8;
  freno = false;
});

// La chat e la spiegazione col modello «caro» nel profilo normale; nessuna chiave di fabbrica.
async function prepara(app) {
  await app.evaluate((_, { b, opus }) => {
    if (!globalThis.__filoFetchVero) {
      const vero = globalThis.fetch;
      globalThis.__filoFetchVero = vero;
      globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    }
    const D = globalThis.__filoDefaults;
    const orig = globalThis.__filoDefaultsOrigGet || D.get;
    globalThis.__filoDefaultsOrigGet = orig;
    D.get = () => {
      const o = orig();
      return {
        ...o, apiKeys: {},
        modelRegistry: { ...o.modelRegistry, caro: { provider: 'openrouter', model: opus, inputs: ['text', 'image'], outputs: ['text'] } },
        models: { ...o.models, filo_chat: 'caro', explain: 'caro' },
      };
    };
  }, { b: base, opus: OPUS });
}

async function home(app) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

async function chiedi(pagina, testo) {
  await pagina.locator('#input').fill(testo);
  await pagina.locator('#sendBtn').click();
  return pagina.locator('.dash-bubble-filo').last();
}

const dentro = (app) => expect.poll(() => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto().stato), { timeout: 20_000 }).toBe('ok');
const leggiOra = (app) => app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
const leggera = (app) => app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggeraAdesso());
const modelliDi = (parola) => seen.completions.filter((c) => c.testo.includes(parola)).map((c) => c.model);

async function chatCol(app, h, parola) {
  const t0 = Date.now();
  const prima = await h.locator('.dash-bubble-filo').count();
  await chiedi(h, `domanda ${parola}`);
  await expect(h.locator('.dash-bubble-filo').nth(prima)).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  console.log(`[misura] risposta della chat (${parola}): ${Date.now() - t0} ms`);
  await expect.poll(() => modelliDi(`domanda ${parola}`).length, { timeout: 10_000 }).toBeGreaterThan(0);
  return modelliDi(`domanda ${parola}`);
}

test('(a)(b) al 92%: chat su Haiku, spiegazione preparata ferma finché la chiedi; dopo l’azzeramento torna il normale senza riavvio', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await dentro(app);
  restoSettimana = 0.88; // 92% di 11 $
  await leggiOra(app);
  expect(await leggera(app)).toBe(true);

  const inLeggera = await chatCol(app, h, 'leggera');
  expect(inLeggera.length).toBeGreaterThan(0);
  expect(new Set(inLeggera)).toEqual(new Set([HAIKU]));
  // La cronologia mostra il modello che ha risposto davvero.
  const storia = await app.evaluate(async () => (await globalThis.SN_HISTORY?.list?.())?.slice?.(0, 5) || null).catch(() => null);
  if (Array.isArray(storia) && storia.length) expect(storia.some((v) => v.model === 'anthropic/claude-haiku-4.5')).toBe(true);

  // Il tasto destro su una parola: la spiegazione non si prepara da sola, al clic parte.
  const pagina = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Parola</title>'
    + '<p id="t" style="font:18px sans-serif;margin:120px 40px">La fotosintesi trasforma la luce.</p>');
  await pagina.evaluate(() => {
    const n = document.querySelector('#t').firstChild;
    const r = document.createRange();
    r.setStart(n, 3); r.setEnd(n, 14);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await pagina.locator('#t').click({ button: 'right', position: { x: 60, y: 8 } });
  const sezione = menuDi(pagina).locator('.sn-menu-inline-explain');
  const tasto = sezione.locator('.sn-menu-inline-chiedi-tasto');
  await expect(tasto).toBeVisible({ timeout: 15_000 });
  expect(modelliDi('fotosintesi'), 'nessuna spiegazione preparata da sola').toEqual([]);
  await tasto.click();
  await expect(sezione).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(new Set(modelliDi('fotosintesi'))).toEqual(new Set([HAIKU]));
  await pagina.keyboard.press('Escape');

  // Lunedì: OpenRouter ha azzerato, la lettura nuova è sotto il 90%, e la chat torna al modello normale.
  restoSettimana = 10;
  await app.evaluate(() => {
    const M = globalThis.SN_LIMITE_MAIN;
    const L = globalThis.SN_LIMITE_SETTIMANALE;
    M.spostaOrologioPerTest(L.prossimoAzzeramento(M.ora()) + 60_000 - Date.now());
  });
  await leggiOra(app);
  expect(await leggera(app)).toBe(false);
  await h.bringToFront();
  const dopo = await chatCol(app, h, 'lunedi');
  expect(dopo[0]).toBe(OPUS);
  expect(dopo).not.toContain(HAIKU);
});

test('(c) col freno comune acceso, al 10% vale lo stesso del 92%', async ({ app, shell }) => {
  test.setTimeout(90_000);
  freno = true;
  restoSettimana = 9.9; // 10% di 11 $
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await dentro(app);
  await leggiOra(app);
  await expect.poll(() => leggera(app), { timeout: 15_000 }).toBe(true);
  const modelli = await chatCol(app, h, 'freno');
  expect(new Set(modelli)).toEqual(new Set([HAIKU]));
});

test('(d) con la chiave propria al 92% il modello resta quello normale', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await dentro(app);
  restoSettimana = 0.88;
  await leggiOra(app);
  await app.evaluate(async (k) => globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } }), OWN_KEY);
  const modelli = await chatCol(app, h, 'propria');
  expect(modelli[0]).toBe(OPUS);
  expect(modelli).not.toContain(HAIKU);
});

// § 6.3: una funzione spenta dal profilo (il riordino delle schede) chiesta di persona parte lo stesso; il giro da solo no.
test('(e) al 92% «riordina le schede» chiesto a mano chiede il giudizio al modello, il giro da solo resta fermo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await dentro(app);
  for (let i = 0; i < 3; i++) {
    await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><title>Pagina ${i}</title><p>testo ${i}</p>`);
  }
  restoSettimana = 0.88;
  await leggiOra(app);
  expect(await leggera(app)).toBe(true);
  const riordina = (trigger) => app.evaluate(async ({ BrowserWindow }, t) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return JSON.stringify(await w._filoTabs.runAutoTriage({ trigger: t, da: t === 'manual' ? 'chat' : '' }) || {});
  }, trigger);
  const giudizi = () => seen.completions.filter((c) => /schede|tabs/i.test(c.testo) && !c.testo.includes('domanda')).length;
  let prima = giudizi();
  await riordina('idle');
  expect(giudizi(), 'il giro da solo non chiama il modello').toBe(prima);
  prima = seen.completions.length;
  const esito = await riordina('manual');
  expect(seen.completions.length, `chiesto a mano il giudizio parte (esito: ${esito})`).toBeGreaterThan(prima);
});

// § 6.2: il profilo scritto dall'owner nei Modelli predefiniti (config/models.profiloLeggero) decide il modello vero.
test('(f) al 92% la chat usa il modello che l’owner ha scritto nel profilo leggero, non la partenza', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const SCELTO = 'mistralai/mistral-small-3.2';
  await prepara(app);
  await app.evaluate((_, slug) => {
    const D = globalThis.__filoDefaults;
    const prima = D.get;
    D.get = () => ({ ...prima(), profiloLeggero: { filo_chat: slug } });
  }, SCELTO);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await dentro(app);
  restoSettimana = 0.88;
  await leggiOra(app);
  expect(await leggera(app)).toBe(true);
  const modelli = await chatCol(app, h, 'profilo');
  expect(modelli[0]).toBe(SCELTO);
  expect(modelli).not.toContain(HAIKU);
});

// § 6.1: a metà sessione la modalità leggera si accende da sola, dalla rilettura che segue le chiamate con la chiave
// di Filo (nessuna lettura forzata dalla prova).
test('(g) superato il 90% durante la sessione, la chiamata dopo passa al profilo leggero senza riavvio', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await dentro(app);
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().testoPercentuale), { timeout: 15_000 }).toBe('27%');
  expect(await leggera(app)).toBe(false);
  restoSettimana = 0.88; // la spesa della chat porta la settimana al 92%
  const prima = await chatCol(app, h, 'normale');
  expect(prima[0]).toBe(OPUS);
  await expect.poll(() => leggera(app), { timeout: 45_000 }).toBe(true);
  const dopo = await chatCol(app, h, 'dopo');
  expect(dopo[0]).toBe(HAIKU);
});
