// Chiave propria rifiutata: ripiego sui crediti di Filo, e chiave gestita dalla
// pagina Crediti (#629).
//
// Un solo HTTP locale finge tutto quello che sta fuori: OpenRouter (che
// rifiuta la chiave PROPRIA con 401 e serve la PERSONALE), l'identità anonima
// Firebase, le funzioni wallet* e Firestore (dove arriva la riga d'uso).
// Le funzioni e l'identità si spostano con le variabili d'ambiente prima
// del lancio; OpenRouter e Firestore hanno l'indirizzo scritto nel codice, e
// nel main si sostituisce `fetch` con uno che ridirige quei due host qui.
//
// Cosa si asserisce, dal punto di vista di chi usa Filo:
//  (A) con la chiave propria rifiutata la risposta ARRIVA in chat (servita
//      dalla chiave personale), sotto c'è la riga che lo dice, e la riga
//      d'uso parte verso Firestore col suo pseudonimo. Senza il ripiego la
//      chat mostrerebbe un errore: rosso.
//  (B) con la chiave propria valida: una chiamata sola, nessuna riga, nessun
//      avviso.
//  (C) la pagina Crediti: la chiave si vede («…ultimi sei»), spesa e residuo
//      arrivano da OpenRouter, l'ultimo rifiuto è scritto; si toglie con
//      conferma e si mette dal campo; Impostazioni e Crediti sono lo stesso
//      campo, in tutte e due le direzioni.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { statoDi, conta, clicca, scrivi, tastoSullaScheda, paginaDellAiuto, paginaDelloStrato } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { premiNellaBarra } from './helpers/barra.mjs';
import { spiaAvvisiDellaBarra, finestraDavanti } from './helpers/avvisiDellaBarra.mjs';
import { chatAccanto, accantoAperta } from './helpers/chatAccanto.mjs';

// Sui siti spiegazione e Modifica stanno in uno shadow root chiuso (#1071): si leggono dal mondo dei content script.
const testoDi = async (app, page, sel) => (await statoDi(app, page, sel))?.testo || '';

const OWN_KEY = 'sk-or-v1-own-key-123456';
const PERSONAL_KEY = 'sk-or-v1-test-personal';
const PSEUDONYM = 'abcdef0123456789';

let server;
let base = '';
const seen = { completions: [], commits: [], commitRifiutati: [], keyInfo: [], credits: [] };
let ownKeyStatus = 401; // cosa risponde OpenRouter alla chiave propria
let personalKeyStatus = 200; // …e alla personale (402 = anche i crediti di Filo finiti)
let ownKeyLimit = 10;   // il tetto della chiave propria; null = nessun tetto
let ownKeyUsage = 1.5;  // quanto la chiave propria ha speso, secondo OpenRouter
let personalDelayMs = 0; // la personale risponde in ritardo: il riquadro si chiude prima
let redeemed = false;   // il portafoglio esiste solo dopo il riscatto (ogni test riparte da zero)
// Lo pseudonimo che il server lega a questa identità: la regola su wallet-usage prende solo righe firmate così.
let serverPseudonym = PSEUDONYM;
// Una riga con questa azione la regola finta la rifiuta: un rifiuto di cui l'app non sa il perché (#1601).
const AZIONE_RIFIUTATA = 'RIFIUTATA_DAL_SERVER';

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      const url = req.url.split('?')[0];
      const auth = String(req.headers.authorization || '');
      const bearer = auth.replace(/^Bearer\s+/i, '');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }

      // ── Identità anonima e funzioni wallet* ──
      if (url === '/accounts:signUp') {
        return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      }
      if (url === '/token') {
        return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      }
      if (url === '/walletState') {
        if (!redeemed) return json(res, 200, { result: { hasWallet: false, invitesOpen: true, configured: true } });
        return json(res, 200, {
          result: {
            hasWallet: true, pseudonym: serverPseudonym,
            balance: { credits: 4990, creditsGranted: 5000, limitUsd: 4.2, usageUsd: 0.0084, remainingUsd: 4.1916, eurUsd: 1.2, eurPerCredit: 0.0007 },
            stale: false, dailyCredits: 100, invites: [],
          },
        });
      }
      if (url === '/walletReissue') {
        if (!redeemed) return json(res, 200, { result: { status: 'no_wallet' } });
        return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: serverPseudonym } });
      }
      if (url === '/walletRedeem') {
        redeemed = true;
        return json(res, 200, { result: { status: 'ok', key: PERSONAL_KEY, pseudonym: PSEUDONYM, credits: 5000, entryCredits: 5000, migrated: 0, localRequested: 0, inviteCodes: [] } });
      }

      // ── OpenRouter ──
      if (url === '/api/v1/chat/completions') {
        // Si registra l'ULTIMO messaggio: dopo un turno Filo fa altre chiamate
        // (la home si rigenera con la conversazione dentro), e quelle non sono
        // il turno di chat.
        const msgs = Array.isArray(body.messages) ? body.messages : [];
        // Il saluto della home non arriva, come a rete giù: non è una chiamata di queste prove, e non deve né
        // pagare coi crediti né far ricordare o dimenticare un rifiuto della chiave propria.
        if (JSON.stringify(msgs).includes('preparare la dashboard')) { req.socket.destroy(); return; }
        const last = msgs[msgs.length - 1] || {};
        seen.completions.push({ key: bearer, model: body.model, tools: Array.isArray(body.tools) && body.tools.length > 0, lastRole: last.role || '', lastText: JSON.stringify(last.content || '') });
        const status = bearer === OWN_KEY ? ownKeyStatus : (bearer === PERSONAL_KEY ? personalKeyStatus : 401);
        // In streaming OpenRouter apre subito la risposta e la tiene viva con dei commenti finché il modello non
        // scrive: il ritardo sta nel corpo, a ripiego già avvenuto. Senza streaming la risposta arriva tutta alla fine.
        const aperta = body.stream === true && status === 200;
        if (aperta) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write(': OPENROUTER PROCESSING\n\n');
        }
        if (personalDelayMs && bearer === PERSONAL_KEY) await new Promise((r) => setTimeout(r, personalDelayMs));
        // Il 403 è quello della moderazione, come lo scrive OpenRouter: non è la chiave.
        if (status === 403) return json(res, 403, { error: { message: 'Your chosen model requires moderation and your input was flagged', code: 403, metadata: { reasons: ['x'], flagged_input: '…' } } });
        if (status !== 200) return json(res, status, { error: { message: status === 401 ? 'User not found.' : 'no', code: status } });
        const who = bearer === PERSONAL_KEY ? 'RISPOSTA-DALLA-PERSONALE' : 'RISPOSTA-DALLA-PROPRIA';
        // Le richieste senza streaming (la spiegazione nel menu, il riquadro di modifica) vogliono il JSON intero.
        if (body.stream !== true) {
          return json(res, 200, { id: 'gen-1', provider: 'Fake', choices: [{ message: { content: `Ciao: ${who}.` }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.00021 } });
        }
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', choices: [{ delta: { content: `Ciao: ${who}.` } }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.00021 } })}\n\n`);
        res.write('data: [DONE]\n\n');
        return res.end();
      }
      if (url === '/api/v1/auth/key') {
        seen.keyInfo.push(bearer);
        if (bearer !== OWN_KEY && !bearer.startsWith('sk-or-v1-new')) return json(res, 401, { error: { message: 'User not found.' } });
        if (ownKeyLimit == null) return json(res, 200, { data: { label: 'la mia', limit: null, usage: ownKeyUsage, limit_remaining: null } });
        return json(res, 200, { data: { label: 'la mia', limit: ownKeyLimit, usage: ownKeyUsage, limit_remaining: ownKeyLimit - ownKeyUsage } });
      }
      // Il credito dell'account: quello che resta a una chiave senza tetto.
      if (url === '/api/v1/credits') {
        seen.credits.push(bearer);
        return json(res, 200, { data: { total_credits: 25, total_usage: 5.5 } });
      }
      if (url === '/api/v1/generation') return json(res, 404, { error: { message: 'not yet' } });

      // ── Firestore: la riga d'uso ──
      // Il commit è atomico come quello vero: una riga che la regola non prende respinge tutto il lotto.
      if (url.startsWith('/v1/projects/') && url.endsWith(':commit')) {
        const writes = body.writes || [];
        const passa = (w) => redeemed && w.update.fields.pseudonym?.stringValue === serverPseudonym
          && w.update.fields.action?.stringValue !== AZIONE_RIFIUTATA;
        if (!writes.every(passa)) {
          seen.commitRifiutati.push({ auth: bearer, writes });
          return json(res, 403, { error: { code: 403, message: 'Missing or insufficient permissions.', status: 'PERMISSION_DENIED' } });
        }
        seen.commits.push({ auth: bearer, writes });
        return json(res, 200, { writeResults: writes.map(() => ({})) });
      }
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
  seen.completions.length = 0;
  seen.commits.length = 0;
  seen.commitRifiutati.length = 0;
  seen.keyInfo.length = 0;
  seen.credits.length = 0;
  ownKeyStatus = 401;
  personalKeyStatus = 200;
  ownKeyLimit = 10;
  ownKeyUsage = 1.5;
  redeemed = false;
  serverPseudonym = PSEUDONYM;
  personalDelayMs = 0;
});

// OpenRouter e Firestore hanno l'indirizzo scritto nel codice: nel main il
// `fetch` globale li ridirige al finto. Tutto il resto passa com'è.
async function redirectHosts(app) {
  await app.evaluate((_, b) => {
    if (globalThis.__filoFetchVero) return;
    const vero = globalThis.fetch;
    globalThis.__filoFetchVero = vero;
    globalThis.fetch = (url, init) => {
      let u = String(url);
      u = u.replace(/^https:\/\/openrouter\.ai/, b).replace(/^https:\/\/firestore\.googleapis\.com/, b);
      return vero(u, init);
    };
  }, base);
}

// Portafoglio con chiave personale (riscatto dal finto server), modelli
// propri e chiave PROPRIA scritta dall'utente.
async function prepare(app, { ownKey = OWN_KEY } = {}) {
  await redirectHosts(app);
  await app.evaluate(async (_, k) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: k },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  }, ownKey);
}

async function redeemWallet(openTab) {
  const page = await openTab('filo://credits/credits.html');
  await expect(page.locator('#redeemForm')).toBeVisible({ timeout: 15000 });
  await page.fill('#inviteCode', 'abcd-efgh');
  await page.click('#redeemBtn');
  await expect(page.locator('#redeemMsg')).toContainText('riscattato', { timeout: 10000 });
  return page;
}

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

test('(A) chiave propria rifiutata: la risposta arriva coi crediti di Filo, la chat lo dice, la riga d’uso parte', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  await redeemWallet(openTab);
  await prepare(app);

  // Si torna alla home e si chiede qualcosa.
  await home.bringToFront().catch(() => {});
  await home.locator('#input').fill('ciao ripiego');
  await home.locator('#sendBtn').click();

  // SUCCESSO: la risposta c'è, ed è quella servita dalla chiave personale.
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30000 });
  // La riga discreta sotto la risposta.
  const note = home.locator('.dash-bubble-note[data-key-fallback="401"]');
  await expect(note).toBeVisible();
  await expect(note).toContainText('ho risposto con la chiave di Filo');
  // Nessuna bolla d'errore.
  await expect(home.locator('.dash-bubble-actions button', { hasText: 'Riprova' })).toHaveCount(0);
  // Una foto della riga, chiara e scura, da guardare (tests/agent/.out/629/,
  // cartella non tracciata). La home applica il tema da sé al cambio.
  await home.screenshot({ path: 'tests/agent/.out/629/chat-nota-chiaro.png' }).catch(() => {});
  await home.evaluate(async () => { await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }); });
  await new Promise((r) => setTimeout(r, 800));
  await home.screenshot({ path: 'tests/agent/.out/629/chat-nota-scuro.png' }).catch(() => {});

  // OpenRouter ha visto DUE chiamate per questo messaggio: prima la propria
  // (rifiutata), poi la personale, con lo stesso messaggio.
  const mine = seen.completions.filter((c) => c.tools && c.lastRole === 'user' && c.lastText.includes('ciao ripiego'));
  expect(mine.map((c) => c.key)).toEqual([OWN_KEY, PERSONAL_KEY]);

  // La riga d'uso parte verso Firestore col pseudonimo del portafoglio e il
  // token dell'installazione: è una chiamata pagata dalla chiave personale.
  await expect.poll(() => seen.commits.length, { timeout: 20000 }).toBeGreaterThan(0);
  const write = seen.commits[0].writes[0];
  expect(seen.commits[0].auth).toBe('anon-id-token');
  expect(write.update.name).toMatch(/\/wallet-usage\/[A-Za-z0-9]{20}$/);
  expect(write.currentDocument).toEqual({ exists: false });
  const f = write.update.fields;
  expect(f.pseudonym.stringValue).toBe(PSEUDONYM);
  expect(f.action.stringValue).toBeTruthy();
  expect(f.model.stringValue).toContain('deepseek');
  expect(Number(f.promptTokens.integerValue)).toBe(12);
  expect(Number(f.completionTokens.integerValue)).toBe(5);
  expect(f.costUsd.doubleValue).toBeCloseTo(0.00021, 6);
  expect(Object.keys(f).sort()).toEqual(['action', 'at', 'completionTokens', 'costUsd', 'credits', 'model', 'promptTokens', 'pseudonym', 'servedBy'].sort());

  // La pagina Crediti ricorda il rifiuto. (openTab ritrova la scheda già
  // aperta dal riscatto: si ricarica, così la prova non dipende dall'avviso.)
  const credits = await openTab('filo://credits/credits.html');
  await credits.reload();
  await expect(credits.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyTail')).toHaveText('…123456');
  await expect(credits.locator('#ownKeyRefusal')).toBeVisible();
  await expect(credits.locator('#ownKeyRefusal')).toContainText('prova prima lei');
});

test('(B) chiave propria valida: una chiamata sola, nessun avviso, nessuna riga d’uso', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  ownKeyStatus = 200;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  await redeemWallet(openTab);
  await prepare(app);

  await home.locator('#input').fill('ciao propria');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PROPRIA', { timeout: 30000 });
  await expect(home.locator('.dash-bubble-note')).toHaveCount(0);
  const mine = seen.completions.filter((c) => c.tools && c.lastRole === 'user' && c.lastText.includes('ciao propria'));
  expect(mine.map((c) => c.key)).toEqual([OWN_KEY]);
  // Con la chiave propria il consumo è affar suo: nessuna riga (si aspetta
  // più del ritardo di scrittura, che è di tre secondi).
  await new Promise((r) => setTimeout(r, 6000));
  expect(seen.commits.length).toBe(0);

  const credits = await openTab('filo://credits/credits.html');
  await credits.reload();
  await expect(credits.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyRefusal')).toBeHidden();
  await expect(credits.locator('#ownKeyRule')).toContainText('prova prima lei');
});

test('(C) la pagina Crediti gestisce la chiave: si vede, dice spesa e residuo, si toglie con conferma, si mette; Impostazioni e Crediti sono lo stesso campo', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  // Un rifiuto già registrato (come dopo un ripiego).
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.setRaw('walletOwnKeyRefusal', { at: '2026-09-18T07:41:00.000Z', status: 402, detail: '' });
  });

  const page = await openTab('filo://credits/credits.html');
  const schedaCrediti = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId);
  await page.reload();
  const have = page.locator('#ownKeyHave');
  await expect(have).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#ownKeyForm')).toBeHidden();
  await expect(page.locator('#ownKeyTail')).toHaveText('…123456');
  // Spesa e residuo li dice OpenRouter per QUELLA chiave.
  await expect(page.locator('#ownKeyBalance')).toHaveText('Spesi 1,50 $ · restano 8,50 $ su 10,00 $', { timeout: 10000 });
  expect(seen.keyInfo).toContain(OWN_KEY);
  await expect(page.locator('#ownKeyRefusal')).toContainText('18 set');
  await expect(page.locator('#ownKeyRefusal')).toContainText('credito è finito');

  // Togliere chiede conferma; «Annulla» non toglie niente.
  await page.click('#ownKeyRemoveBtn');
  await expect(page.locator('#ownKeyConfirm')).toBeVisible();
  await page.click('#ownKeyRemoveNo');
  await expect(page.locator('#ownKeyConfirm')).toBeHidden();
  await expect(have).toBeVisible();
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter)).toBe(OWN_KEY);

  // Confermando, la chiave sparisce dalle impostazioni (stringa vuota, come
  // fanno le Impostazioni) e con lei il rifiuto registrato.
  await page.click('#ownKeyRemoveBtn');
  await page.click('#ownKeyRemoveYes');
  await expect(page.locator('#ownKeyForm')).toBeVisible({ timeout: 10000 });
  await expect(have).toBeHidden();
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter)).toBe('');
  expect(await app.evaluate(async () => globalThis.SN_STORAGE.getRaw('walletOwnKeyRefusal', null))).toBeNull();
  // Nelle Impostazioni il campo è vuoto: stesso campo.
  const options = await openTab('filo://options/options.html');
  await expect.poll(() => options.locator('#apiKey').inputValue(), { timeout: 10000 }).toBe('');

  // Si mette dal campo di Crediti: vuoto e soli spazi non passano. Si torna sulla scheda come fa chi la usa: dietro,
  // la pagina Crediti non si rilegge (#2059), e la strada inversa qui sotto vuole Crediti davanti.
  await shell.evaluate((id) => window.filoShell.tabs.activate(id), schedaCrediti);
  await page.bringToFront().catch(() => {});
  await page.fill('#ownKeyInput', '   ');
  await page.click('#ownKeySaveBtn');
  await expect(page.locator('#ownKeyMsg')).toBeVisible();
  await expect(page.locator('#ownKeyForm')).toBeVisible();
  await page.fill('#ownKeyInput', ' sk-or-v1-new-key-654321 ');
  await page.click('#ownKeySaveBtn');
  await expect(have).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#ownKeyTail')).toHaveText('…654321');
  await expect(page.locator('#ownKeyRefusal')).toBeHidden();
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter)).toBe('sk-or-v1-new-key-654321');
  // …e le Impostazioni la vedono (ricaricate: quella pagina legge all'apertura).
  await options.reload();
  await expect.poll(() => options.locator('#apiKey').inputValue(), { timeout: 10000 }).toBe('sk-or-v1-new-key-654321');

  // Strada inversa: cambiata dalle Impostazioni, la pagina Crediti aperta
  // accanto si aggiorna da sola.
  await options.evaluate(async () => {
    await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { apiKeys: { openrouter: 'sk-or-v1-new-key-999999' } } });
  });
  await expect(page.locator('#ownKeyTail')).toHaveText('…999999', { timeout: 10000 });
  await options.evaluate(async () => {
    await chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { apiKeys: { openrouter: '' } } });
  });
  await expect(page.locator('#ownKeyForm')).toBeVisible({ timeout: 10000 });
});

// Le quattro porte del primo giro di verifica del ramo.
test('(D) chiave senza tetto: resta il credito dell’account; senza portafoglio il «Togli» non promette la settimana di Filo e la chat dice che è la TUA chiave a secco; con tutte e due a secco lo dice', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  ownKeyLimit = null;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  await prepare(app); // chiave propria, NESSUN portafoglio

  // Senza portafoglio: la domanda del «Togli» non promette la settimana di Filo, dice che serve un posto.
  const page = await openTab('filo://credits/credits.html');
  await expect(page.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#ownKeyRule')).toContainText('Paghi tu');
  await page.click('#ownKeyRemoveBtn');
  await expect(page.locator('#ownKeyConfirmText')).not.toContainText('la tua settimana');
  await expect(page.locator('#ownKeyConfirmText')).toContainText('posto');
  await page.click('#ownKeyRemoveNo');
  // Chiave senza tetto: la riga dice quanto resta sul conto (25 − 5,5).
  await expect(page.locator('#ownKeyBalance')).toHaveText('Spesi 1,50 $ · restano 19,50 $ sul tuo conto OpenRouter', { timeout: 10000 });
  expect(seen.credits).toContain(OWN_KEY);

  // In chat, senza portafoglio: è la TUA chiave a essere a secco, e la strada
  // è un invito (non «i crediti di domani», che non arrivano).
  await home.bringToFront().catch(() => {});
  await home.locator('#input').fill('ciao senza portafoglio');
  await home.locator('#sendBtn').click();
  const err1 = home.locator('.dash-bubble-filo').last();
  await expect(err1).toContainText('a tua chiave OpenRouter non ha più credito', { timeout: 30000 });
  await expect(err1).not.toContainText('con la chiave di Filo');
  await expect(err1).not.toContainText('domani');
  await expect(home.locator('.dash-bubble-actions button', { hasText: 'Apri Uso di Filo' })).toHaveCount(1);

  // Col portafoglio ma anche la personale al limite della settimana (#3148): lo dice, e dice quando si riparte.
  await redeemWallet(openTab);
  personalKeyStatus = 402;
  await home.bringToFront().catch(() => {});
  await home.locator('#input').fill('ciao tutte e due');
  await home.locator('#sendBtn').click();
  const err2 = home.locator('.dash-bubble-filo').last();
  await expect(err2).toContainText('hai raggiunto anche il limite di questa settimana', { timeout: 30000 });
  await expect(err2).toContainText('si riparte');
  const mine = seen.completions.filter((c) => c.tools && c.lastRole === 'user' && c.lastText.includes('ciao tutte e due'));
  expect(mine.map((c) => c.key)).toEqual([OWN_KEY, PERSONAL_KEY]);
  // E il «Togli» adesso dice che si passa alla settimana di Filo.
  await page.reload();
  await expect(page.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await page.click('#ownKeyRemoveBtn');
  await expect(page.locator('#ownKeyConfirmText')).toContainText('la tua settimana');
});

test('(E) le Impostazioni già aperte non si portano via la chiave messa in Crediti (né rimettono quella tolta)', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app, { ownKey: '' }); // modelli propri, campo della chiave vuoto
  const options = await openTab('filo://options/options.html');
  await expect(options.locator('#apiKey')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => options.locator('#apiKey').inputValue(), { timeout: 10000 }).toBe('');

  // La chiave si mette in Crediti, con le Impostazioni ancora aperte.
  const page = await openTab('filo://credits/credits.html');
  await page.reload();
  await expect(page.locator('#ownKeyForm')).toBeVisible({ timeout: 15000 });
  await page.fill('#ownKeyInput', OWN_KEY);
  await page.click('#ownKeySaveBtn');
  await expect(page.locator('#ownKeyHave')).toBeVisible({ timeout: 10000 });
  // Le Impostazioni si sono riallineate da sole…
  await expect.poll(() => options.locator('#apiKey').inputValue(), { timeout: 10000 }).toBe(OWN_KEY);
  // …e un cambio qualunque lì non tocca la chiave.
  await options.bringToFront().catch(() => {});
  await options.fill('#monthlyLimit', '7');
  await options.dispatchEvent('#monthlyLimit', 'change');
  await new Promise((r) => setTimeout(r, 1500));
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter)).toBe(OWN_KEY);
  await expect(page.locator('#ownKeyHave')).toBeVisible();

  // Strada inversa: tolta in Crediti, un altro salvataggio delle Impostazioni non la rimette.
  await page.bringToFront().catch(() => {});
  await page.click('#ownKeyRemoveBtn');
  await page.click('#ownKeyRemoveYes');
  await expect(page.locator('#ownKeyForm')).toBeVisible({ timeout: 10000 });
  await expect.poll(() => options.locator('#apiKey').inputValue(), { timeout: 10000 }).toBe('');
  await options.bringToFront().catch(() => {});
  await options.fill('#monthlyLimit', '8');
  await options.dispatchEvent('#monthlyLimit', 'change');
  await new Promise((r) => setTimeout(r, 1500));
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter)).toBe('');
  await expect(page.locator('#ownKeyForm')).toBeVisible();
});

// ── Secondo giro di verifica del ramo ────────────────────────────────────────
//  (F) il rifiuto ricordato in Crediti si supera da solo quando la chiave torna
//      a rispondere (conto ricaricato), e la riga della spesa si aggiorna con
//      la pagina aperta, senza ricaricarla;
//  (G) un 403 di moderazione non è la chiave: nessun ripiego, nessun rifiuto
//      in Crediti, e la chat parla del contenuto, senza il tasto «Apri Uso di Filo».
test('(F) la chiave torna a funzionare: Crediti dimentica il rifiuto e aggiorna la spesa, a pagina aperta', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  const credits = await redeemWallet(openTab);
  await prepare(app);
  await credits.reload();
  await expect(credits.locator('#ownKeyBalance')).toContainText('Spesi 1,50 $', { timeout: 15000 });

  // Rifiutata (401): il ripiego, e Crediti lo ricorda.
  await home.locator('#input').fill('ciao rifiuto');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30000 });
  await expect(credits.locator('#ownKeyRefusal')).toBeVisible({ timeout: 15000 });

  // Il conto viene ricaricato: la chiave risponde, e ha speso di più.
  ownKeyStatus = 200;
  ownKeyUsage = 2.5;
  await home.locator('#input').fill('ciao di nuovo');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PROPRIA', { timeout: 30000 });
  // SUCCESSO: la pagina Crediti, ancora aperta, non dice più che la chiave è
  // rifiutata, e la riga della spesa è quella nuova. Senza il fix la riga
  // rossa restava (per sempre) e la spesa a 1,50 fino al ricaricamento.
  await expect(credits.locator('#ownKeyRefusal')).toBeHidden({ timeout: 15000 });
  await expect(credits.locator('#ownKeyBalance')).toContainText('Spesi 2,50 $', { timeout: 15000 });
  await expect(credits.locator('#ownKeyRule')).toContainText('prova prima lei');
  // E ricaricata dice lo stesso: il rifiuto è dimenticato davvero, non solo nascosto.
  await credits.reload();
  await expect(credits.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyRefusal')).toBeHidden();
});

test('(G) un 403 di moderazione non è la chiave: nessun ripiego, nessun rifiuto in Crediti, la chat parla del contenuto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 403;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  const credits = await redeemWallet(openTab);
  await prepare(app);

  await home.locator('#input').fill('testo segnalato');
  await home.locator('#sendBtn').click();
  const bolla = home.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText('moderazione', { timeout: 30000 });
  await expect(bolla).toContainText('chiave è a posto');
  await expect(bolla.locator('button', { hasText: 'Apri Uso di Filo' })).toHaveCount(0);
  // Una chiamata sola: la stessa richiesta non si rimanda coi crediti di Filo.
  const mine = seen.completions.filter((c) => c.tools && c.lastRole === 'user' && c.lastText.includes('testo segnalato'));
  expect(mine.map((c) => c.key)).toEqual([OWN_KEY]);
  // Crediti non segna un rifiuto.
  await credits.reload();
  await expect(credits.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyRefusal')).toBeHidden();
  await expect(credits.locator('#ownKeyRule')).toContainText('prova prima lei');
});

// ── #662: le porte rimaste aperte dopo i giri di verifica del #629 ───────────
//  (H) il «Prova» delle Impostazioni (accanto alla chiave e su ogni riga dei
//      modelli) misura LA chiave: rifiutata, lo dice col perché, senza ripiego;
//  (I) «spiega» su una pagina web, dal riquadro e dal tasto destro: la riga
//      della chat sotto la risposta; e così il riquadro di modifica;
//  (J) il ripiego che non produce niente non fa dire a Crediti che Filo ha
//      usato i crediti; quando poi risponde, sì;
//  (K) Crediti aperta: quando arriva il rifiuto anche spesa e residuo si
//      aggiornano, senza ricaricare.
const CONTA = 'Conta da 1 a 20';

test('(H) il «Prova» delle Impostazioni con la chiave propria rifiutata: dice che OpenRouter l’ha rifiutata e perché, senza usare i crediti di Filo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const credits = await redeemWallet(openTab);
  await prepare(app);
  const options = await openTab('filo://options/options.html');
  await expect(options.locator('#apiKey')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => options.locator('#apiKey').inputValue(), { timeout: 10000 }).toBe(OWN_KEY);

  await options.click('#testOpenrouter');
  const status = options.locator('#testOpenrouterStatus');
  await expect(status).toContainText('OpenRouter ha rifiutato questa chiave (il suo credito è finito)', { timeout: 30000 });
  await expect(status).not.toContainText('tok/s');
  const prove = () => seen.completions.filter((c) => c.lastText.includes(CONTA)).map((c) => c.key);
  expect(prove()).toEqual([OWN_KEY]);
  await options.screenshot({ path: 'tests/.shots/662-prova-chiave-rifiutata.png' }).catch(() => {});

  // Lo stesso «Prova» sulla riga di un modello: passa dalla stessa strada.
  const row = options.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head)').first();
  await row.locator('.sn-model-test').click();
  await expect(row.locator('.sn-model-row-status')).toContainText('OpenRouter ha rifiutato questa chiave', { timeout: 30000 });
  expect(prove()).toEqual([OWN_KEY, OWN_KEY]);

  // Una prova non salva niente: Crediti non si è segnata un rifiuto (né un uso dei crediti).
  await credits.reload();
  await expect(credits.locator('#ownKeyHave')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyRefusal')).toBeHidden();

  // Ricaricato il conto, la stessa prova risponde coi tempi della chiave.
  ownKeyStatus = 200;
  await options.click('#testOpenrouter');
  await expect(status).toContainText('tok/s', { timeout: 30000 });
  expect(prove()).toEqual([OWN_KEY, OWN_KEY, OWN_KEY]);
});

test('(I) «spiega» su una pagina con la chiave propria rifiutata: il riquadro, il tasto destro e il riquadro di modifica dicono che hanno pagato i crediti di Filo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Prova</title>'
    + '<p id="t" style="font:18px sans-serif;margin:120px 40px">La fotosintesi trasforma la luce in zuccheri.</p>');
  const seleziona = () => page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.querySelector('#t'));
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  });

  // La scorciatoia di «spiega»: su un sito è la chat della home accanto alla pagina (#2259), con la sua riga.
  const chat = await spiegaNellaChat(app, seleziona);
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-DALLA-PERSONALE' }).first()).toBeVisible({ timeout: 30000 });
  await expect(chat.locator('.dash-bubble-note').first())
    .toContainText('OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.', { timeout: 15000 });
  await chat.screenshot({ path: 'tests/.shots/662-spiega-chat-accanto.png' }).catch(() => {});
  // Una domanda dopo, nella stessa chat: anche lei pagata così, e la riga resta a dirlo.
  const risposte = chat.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-DALLA-PERSONALE' });
  const primaDomanda = await risposte.count();
  await chat.locator('#input').fill('e poi?');
  await chat.locator('#sendBtn').click();
  await expect.poll(() => risposte.count(), { timeout: 30000 }).toBeGreaterThan(primaDomanda);
  await expect(chat.locator('.dash-bubble-note').first()).toContainText('ho risposto con la chiave di Filo');
  const noteConLaPersonale = await chat.locator('.dash-bubble-note').count();

  // Il tasto destro: la spiegazione nel menu (col tema scuro, da guardare nella foto).
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await seleziona();
  await page.locator('#t').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible({ timeout: 10000 });
  const sezione = menu.locator('.sn-menu-inline-explain');
  await expect(sezione).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30000 });
  await expect(sezione.locator('.sn-key-fallback')).toContainText('ho risposto con la chiave di Filo');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/662-spiega-menu.png' }).catch(() => {});
  await page.keyboard.press('Escape');

  // Con la chiave che torna a rispondere nessuna riga nuova: la risposta l'ha pagata lei.
  ownKeyStatus = 200;
  await page.evaluate(() => { document.querySelector('#t').textContent = 'Un’altra frase, da spiegare con la chiave buona.'; });
  await spiegaNellaChat(app, seleziona);
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'RISPOSTA-DALLA-PROPRIA' }).first()).toBeVisible({ timeout: 30000 });
  expect(await chat.locator('.dash-bubble-note').count()).toBe(noteConLaPersonale);
});

// «spiega» da tastiera su un sito: la chat accanto alla pagina, che parte con la selezione (#2259).
async function spiegaNellaChat(app, seleziona) {
  await app.evaluate(async () => { await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }); });
  await seleziona();
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.__filoShortcuts.dispatch('explain-selection', win);
  });
  return chatAccanto(app);
}

test('(I2) il riquadro di modifica del testo: la proposta pagata coi crediti di Filo lo dice, e la riga sparisce con la proposta dopo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 401;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Modulo</title>'
    + '<textarea id="campo" style="margin:120px 40px;width:400px;height:80px;font:16px sans-serif">Un testo con un erore.</textarea>');
  // I passi dell'utente: seleziona il testo nella casella, tasto destro, «Modifica», «Correggi».
  await page.locator('#campo').click();
  await page.evaluate(() => { const t = document.querySelector('#campo'); t.focus(); t.select(); });
  await page.locator('#campo').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible({ timeout: 10000 });
  await menu.locator('.sn-menu-item', { hasText: 'Modifica' }).click();
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox'))?.visibile, { timeout: 10000 }).toBe(true);
  await clicca(app, page, '.sn-editbox button[data-sc="fix"]');
  await expect.poll(() => testoDi(app, page, '.sn-editbox-proposed'), { timeout: 30000 }).toContain('RISPOSTA-DALLA-PERSONALE');
  await expect.poll(() => testoDi(app, page, '.sn-editbox .sn-key-fallback'))
    .toBe('OpenRouter ha rifiutato la tua chiave (non la riconosce): ho risposto con la chiave di Filo.');
  await page.screenshot({ path: 'tests/.shots/662-modifica.png' }).catch(() => {});
  ownKeyStatus = 200;
  await clicca(app, page, '.sn-editbox button[data-sc="formal"]');
  await expect.poll(() => testoDi(app, page, '.sn-editbox-proposed'), { timeout: 30000 }).toContain('RISPOSTA-DALLA-PROPRIA');
  expect(await conta(app, page, '.sn-editbox .sn-key-fallback')).toBe(0);
});

test('(J) il ripiego che non produce niente (la personale risponde 500): Crediti ricorda il rifiuto ma non dice che Filo ha usato i crediti; quando il ripiego risponde, sì', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  personalKeyStatus = 500;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  const credits = await redeemWallet(openTab);
  await prepare(app);

  await home.bringToFront().catch(() => {});
  await home.locator('#input').fill('ciao ripiego caduto');
  await home.locator('#sendBtn').click();
  const mine = () => seen.completions.filter((c) => c.tools && c.lastRole === 'user' && c.lastText.includes('ciao ripiego caduto')).map((c) => c.key);
  await expect.poll(mine, { timeout: 30000 }).toEqual(expect.arrayContaining([OWN_KEY, PERSONAL_KEY]));
  await expect(home.locator('.dash-bubble-note')).toHaveCount(0);
  await credits.reload();
  await expect(credits.locator('#ownKeyRefusal')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyRefusal')).toContainText('il suo credito è finito');
  await expect(credits.locator('#ownKeyRefusal')).not.toContainText('ha usato la tua settimana');
  await expect(credits.locator('#ownKeyRefusal')).toContainText('se la rifiuta, Filo usa la tua settimana');
  await credits.screenshot({ path: 'tests/.shots/662-crediti-ripiego-caduto.png' }).catch(() => {});
  expect(seen.commits.length).toBe(0);

  // Il servizio torna: il ripiego risponde, e adesso sì che i crediti sono stati usati.
  personalKeyStatus = 200;
  await home.bringToFront().catch(() => {});
  await home.locator('#input').fill('ciao ripiego riuscito');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30000 });
  await expect(credits.locator('#ownKeyRefusal')).toContainText('ha usato la tua settimana', { timeout: 15000 });
});

test('(K) Crediti aperta quando OpenRouter comincia a rifiutare la chiave: spesa e residuo si aggiornano insieme alla riga del rifiuto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 200;
  ownKeyUsage = 1.23;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  const credits = await redeemWallet(openTab);
  await prepare(app);
  await credits.reload();
  await expect(credits.locator('#ownKeyBalance')).toHaveText('Spesi 1,23 $ · restano 8,77 $ su 10,00 $', { timeout: 15000 });

  // Il credito finisce mentre la pagina è aperta.
  ownKeyStatus = 402;
  ownKeyUsage = 10;
  await home.bringToFront().catch(() => {});
  await home.locator('#input').fill('ciao credito finito');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30000 });
  await expect(credits.locator('#ownKeyRefusal')).toBeVisible({ timeout: 15000 });
  await expect(credits.locator('#ownKeyBalance')).toHaveText('Spesi 10,00 $ · restano 0,00 $ su 10,00 $', { timeout: 15000 });
});

test('(L) l’Aiuto della pagina con la chiave propria rifiutata: la riga del ripiego compare una volta, non a ogni risposta pagata così', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 401;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Sito</title><p>Un sito qualunque.</p>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  // Su un sito l'Aiuto sta nello strato sopra la scheda (#1509.3).
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  const chiedi = async (testo) => {
    const prima = await aiuto.locator('.sn-sidebar-msg-assistant').count();
    await aiuto.fill('.sn-sidebar-input textarea', testo);
    await aiuto.press('.sn-sidebar-input textarea', 'Enter');
    await expect(aiuto.locator('.sn-sidebar-msg-assistant')).toHaveCount(prima + 1, { timeout: 30_000 });
  };
  const righe = aiuto.locator('.sn-sidebar-log', { hasText: 'ho risposto con la chiave di Filo' });

  await chiedi('dove sono le impostazioni?');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('RISPOSTA-DALLA-PERSONALE');
  await expect(righe).toHaveCount(1);
  await expect(righe).toContainText('OpenRouter ha rifiutato la tua chiave (non la riconosce)');
  await aiuto.screenshot({ path: 'tests/.shots/662-aiuto.png' }).catch(() => {});
  await chiedi('e il tema scuro?');
  await expect(righe).toHaveCount(1);
  // La chiave risponde di nuovo, poi torna a essere rifiutata: la riga torna.
  ownKeyStatus = 200;
  await chiedi('grazie');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('RISPOSTA-DALLA-PROPRIA');
  ownKeyStatus = 401;
  await chiedi('ancora una cosa');
  await expect(righe).toHaveCount(2);
});

test('(M) «Traduci la pagina» con la chiave propria rifiutata: al primo pezzo pagato così un avviso lo dice, una volta sola', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><html lang="en"><meta charset="utf-8"><title>Article</title>'
    + '<p id="p1">The quick brown fox jumps over the lazy dog, again and again, in the morning light.</p>');
  const avvisi = await osservaAvvisi(app);
  await premiNellaBarra(app, 'translate');
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
  await expect.poll(avvisi, { timeout: 30_000 }).toContain(RIGA);
  await page.waitForTimeout(6000);
  expect((await avvisi()).split(RIGA).length - 1).toBe(1);
});

test('(O) il «Prova» delle righe dei modelli predefiniti con la chiave propria rifiutata: dice che OpenRouter l’ha rifiutata e perché, senza ripiego', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await redirectHosts(app);
  // «Usa i modelli predefiniti» resta acceso: è lo stato di partenza.
  await app.evaluate(async (_, k) => { await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } }); }, OWN_KEY);
  const options = await openTab('filo://options/options.html');
  const row = options.locator('#defaultModelsList .sn-default-model-row:not(.sn-model-row-head)').first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await row.locator('.sn-model-test').click();
  await expect(row.locator('.sn-model-row-status')).toContainText('OpenRouter ha rifiutato questa chiave (il suo credito è finito)', { timeout: 30000 });
  const prove = seen.completions.filter((c) => c.lastText.includes(CONTA)).map((c) => c.key);
  expect(prove).toEqual([OWN_KEY]);
});

test('(P) le strade che non scrivono la riga del ripiego lo dicono con un avviso: «Trascrivi» una zona della pagina; «spiega», che la scrive nel riquadro, non ne aggiunge uno', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Scansione</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Un testo da trascrivere</p>');
  const avvisi = await osservaAvvisi(app);
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';

  // «Trascrivi» (barra laterale, «Altro…»): il testo arriva coi crediti di Filo, e l'avviso lo dice.
  const prima = seen.completions.length;
  await premiNellaBarra(app, 'transcribe');
  await expect(page.locator('.sn-region-overlay')).toBeVisible({ timeout: 10000 });
  await page.mouse.move(30, 100);
  await page.mouse.down();
  await page.mouse.move(300, 140, { steps: 5 });
  await page.mouse.move(500, 180, { steps: 5 });
  await page.mouse.up();
  // Il testo letto sta nel riquadro di Trascrivi, nello strato sopra la scheda (#2374): letto, si chiude.
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-tr-overlay')).toBeVisible({ timeout: 30_000 });
  await expect(strato.locator('.sn-tr-overlay .sn-rinomina-rotella')).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(avvisi, { timeout: 10_000 }).toContain(RIGA);
  expect(seen.completions.slice(prima).map((c) => c.key).slice(0, 2)).toEqual([OWN_KEY, PERSONAL_KEY]);
  await strato.keyboard.press('Escape');
  await expect(strato.locator('.sn-tr-overlay')).toHaveCount(0);

  // «spiega» dopo: la riga sta nella chat accanto alla pagina (#2259), e la frase non torna in un secondo avviso.
  const chat = await spiegaNellaChat(app, () => page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.querySelector('#t'));
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }));
  await expect(chat.locator('.dash-bubble-note').first()).toContainText(RIGA, { timeout: 30000 });
  await page.waitForTimeout(1500);
  expect((await avvisi()).split(RIGA).length - 1).toBe(1);
});

// La riga sotto la risposta e l'avviso sono la stessa frase: le chiamate che accompagnano la
// richiesta (i lavori sulla pagina) non la ripetono in un avviso. L'avviso è di Filo e sta
// nella barra della finestra (#1509): si guarda lì, con la finestra davanti come chi usa Filo.
async function osservaAvvisi(app, { davanti = true } = {}) {
  await finestraDavanti(app, davanti);
  const barra = await spiaAvvisiDellaBarra(app);
  return async () => (await barra.testi()).join(' | ');
}

test('(Q) la chat della home con la chiave propria rifiutata: la riga sotto la risposta, e nessun avviso che la ripete', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  ownKeyStatus = 402;
  const { home } = await homeDavanti(app, shell, openTab);
  const avvisi = await osservaAvvisi(app);
  await home.locator('#input').fill('ciao ripiego');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30000 });
  await expect(home.locator('.dash-bubble-note')).toContainText('ho risposto con la chiave di Filo');
  await home.waitForTimeout(6000);
  expect(await avvisi()).not.toContain('con la chiave di Filo');
});

test('(R) l’Aiuto della pagina con la chiave propria rifiutata: la riga sta sotto la risposta, e nessun avviso la ripete', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Sito</title><p>Un sito qualunque.</p>');
  const avvisi = await osservaAvvisi(app);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  // Su un sito l'Aiuto sta nello strato sopra la scheda (#1509.3): anche da lì nessun avviso ripete la riga.
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'dove sono le impostazioni?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('RISPOSTA-DALLA-PERSONALE', { timeout: 30_000 });
  const riga = aiuto.locator('.sn-sidebar-log', { hasText: 'ho risposto con la chiave di Filo' });
  await expect(riga).toHaveCount(1);
  const dopoLaRisposta = await riga.evaluate((el) => {
    const risposta = [...document.querySelectorAll('.sn-sidebar-msg-assistant')].pop();
    return Boolean(risposta && (risposta.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(dopoLaRisposta).toBe(true);
  await page.waitForTimeout(6000);
  expect(await avvisi()).not.toContain('con la chiave di Filo');
});

// La spiegazione anticipata parte appena si seleziona un testo: pagata col ripiego, conta come detta
// solo se la riga arriva a schermo (il menu aperto), altrimenti la dice l'avviso.
async function selezionaColMouse(page, sel) {
  const box = await page.locator(sel).boundingBox();
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
}

test('(S) selezionare un testo con la chiave propria rifiutata, senza aprire il menu: la spiegazione anticipata la pagano i crediti di Filo, e un avviso lo dice', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Selezione</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Un testo da spiegare</p>');
  const avvisi = await osservaAvvisi(app);
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
  const prima = seen.completions.length;
  await selezionaColMouse(page, '#t');
  await expect.poll(() => seen.completions.slice(prima).map((c) => c.key).join(','), { timeout: 15_000 })
    .toContain(`${OWN_KEY},${PERSONAL_KEY}`);
  await expect.poll(avvisi, { timeout: 15_000 }).toContain(RIGA);
});

test('(T) selezionare un testo e aprire subito il menu: la riga del ripiego sta sotto la spiegazione, e nessun avviso la ripete', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Selezione</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Un testo da spiegare</p>');
  const avvisi = await osservaAvvisi(app);
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
  await selezionaColMouse(page, '#t');
  const box = await page.locator('#t').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect(menuDi(page).locator('.sn-menu-inline-explain .sn-key-fallback')).toHaveText(RIGA, { timeout: 20_000 });
  await page.waitForTimeout(6000);
  expect(await avvisi()).not.toContain('con la chiave di Filo');
});

for (const quando of ['prima', 'appena', 'letta']) {
  test(`esplora menu chiuso ${quando}`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(120_000);
    ownKeyStatus = 402;
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    await redeemWallet(openTab);
    await prepare(app);
    const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Selezione</title>'
      + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Un testo da spiegare</p>');
    const avvisi = await osservaAvvisi(app);
    const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
    if (quando === 'prima') personalDelayMs = 5000;
    const prima = seen.completions.length;
    await selezionaColMouse(page, '#t');
    const box = await page.locator('#t').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible({ timeout: 10_000 });
    if (quando === 'prima') await expect.poll(() => seen.completions.slice(prima).map((c) => c.key).join(','), { timeout: 15_000 }).toContain(PERSONAL_KEY);
    else await expect(menuDi(page).locator('.sn-menu-inline-explain .sn-key-fallback')).toHaveText(RIGA, { timeout: 20_000 });
    if (quando === 'letta') await page.waitForTimeout(2500);
    await page.keyboard.press('Escape');
    await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0, { timeout: 5_000 });
    if (quando === 'letta') {
      await page.waitForTimeout(6000);
      expect(await avvisi()).not.toContain('con la chiave di Filo');
    } else await expect.poll(avvisi, { timeout: 20_000 }).toContain(RIGA);
  });
}

test('esplora immagine e collegamento', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Img</title>'
    + '<canvas id="c" width="200" height="200" hidden></canvas><img id="i" width="200" height="200" style="margin:100px">'
    + '<script>const c=document.getElementById("c");const x=c.getContext("2d");x.fillStyle="#c33";x.fillRect(0,0,200,200);x.fillStyle="#fff";x.fillRect(50,50,80,80);document.getElementById("i").src=c.toDataURL();</script>');
  const avvisi = await osservaAvvisi(app);
  await page.locator('#i').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(9000);
  console.log('MENU:', await menuDi(page).locator('.sn-menu').innerText());
  console.log('AVVISI:', JSON.stringify(await avvisi()));
  await expect(menuDi(page).locator('.sn-key-fallback')).toHaveCount(1);
  expect(await avvisi()).not.toContain('con la chiave di Filo');
});

// Vale come detta solo la riga rimasta a schermo: un riquadro chiuso prima della risposta, o appena
// arriva, la scrive dove nessuno la legge, e allora la frase la dice l'avviso.
test('(U) il riquadro della traduzione e quello di modifica chiusi prima della risposta pagata coi crediti di Filo, o appena arriva: un avviso lo dice', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  personalDelayMs = 3000;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Chiuso prima</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Una frase da chiudere presto.</p>'
    + '<textarea id="campo" style="margin:40px;width:400px;height:80px;font:16px sans-serif">Un testo con un erore.</textarea>');
  let avvisi = await osservaAvvisi(app);
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
  const allaPersonale = async (prima) => {
    await expect.poll(() => seen.completions.slice(prima).map((c) => c.key).join(','), { timeout: 10_000 }).toContain(PERSONAL_KEY);
  };

  // Il tasto «Traduci» su un testo selezionato (quello di «Spiega» apre la chat accanto, #2259). Selezione da script,
  // senza gesto: nessuna spiegazione anticipata (#1070) che dica la frase al posto suo (#1071.4).
  const traduciDaTastiera = async () => {
    await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelector('#t'));
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      globalThis.__filoShortcuts.dispatch('translate-selection', win);
    });
  };

  // Chiuso mentre la risposta pagata arriva: OpenRouter ha già aperto lo stream con la chiave personale, il riquadro
  // chiuso ferma la sua chiamata, e l'avviso deve venire da lei.
  let prima = seen.completions.length;
  await traduciDaTastiera();
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup'))?.visibile, { timeout: 10000 }).toBe(true);
  await allaPersonale(prima);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('walletOwnKeyRefusal', null))?.usedCredits === true),
    { timeout: 10_000 }).toBe(true);
  await clicca(app, page, '.sn-popup .sn-popup-close');
  await expect.poll(() => conta(app, page, '.sn-popup')).toBe(0);
  await expect.poll(avvisi, { timeout: 30_000 }).toContain(RIGA);
  expect(seen.completions.slice(prima).filter((c) => c.lastText.includes('ha selezionato un testo'))).toEqual([]);

  // Il riquadro di modifica, chiuso con Esc prima della proposta. L'avviso sopra ha già parlato:
  // si riparte da una chiave nuova, come chi la cambia, per sentirlo di nuovo.
  await app.evaluate(async () => { await globalThis.SN_WALLET_MAIN.ownKeyChanged(); });
  avvisi = await osservaAvvisi(app);
  await page.locator('#campo').click();
  await page.evaluate(() => { const t = document.querySelector('#campo'); t.focus(); t.select(); });
  await page.locator('#campo').click({ button: 'right' });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible({ timeout: 10000 });
  await menu.locator('.sn-menu-item', { hasText: 'Modifica' }).click();
  await expect.poll(async () => (await statoDi(app, page, '.sn-editbox'))?.visibile, { timeout: 10000 }).toBe(true);
  prima = seen.completions.length;
  await clicca(app, page, '.sn-editbox button[data-sc="fix"]');
  await allaPersonale(prima);
  await tastoSullaScheda(app, page, 'Escape');
  await expect.poll(() => conta(app, page, '.sn-editbox')).toBe(0);
  await expect.poll(avvisi, { timeout: 30_000 }).toContain(RIGA);

  // La traduzione chiusa appena compare la risposta: la riga è stata a schermo un istante, non letta.
  await app.evaluate(async () => { await globalThis.SN_WALLET_MAIN.ownKeyChanged(); });
  avvisi = await osservaAvvisi(app);
  personalDelayMs = 0;
  await traduciDaTastiera();
  await expect.poll(() => testoDi(app, page, '.sn-popup .sn-key-fallback'), { timeout: 30_000 }).toBe(RIGA);
  await clicca(app, page, '.sn-popup .sn-popup-close');
  await expect.poll(() => conta(app, page, '.sn-popup')).toBe(0);
  await expect.poll(avvisi, { timeout: 30_000 }).toContain(RIGA);
});

// #662.1: l'avviso del ripiego vale come detto quando arriva davanti agli occhi, non quando parte: nella barra della
// finestra davanti (#1509). Nel contenitore la finestra non ha mai il fuoco e Playwright lo finge sulla pagina: passare
// a un'altra applicazione toglie l'uno e l'altro (la pagina nel mondo dei content script, 999); tornando li riprende.
const fuocoSullaPagina = async (app, url, si) => {
  await app.evaluate(async ({ webContents }, { u, s }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === u);
    const torna = s ? 'window.dispatchEvent(new Event(\'focus\'));' : '';
    return wc.executeJavaScriptInIsolatedWorld(999, [{ code: `Document.prototype.hasFocus = () => ${s}; ${torna} 1` }]);
  }, { u: url, s: si });
  await finestraDavanti(app, si);
};

test('(X) selezionare un testo e passare a un’altra applicazione con la chiave propria rifiutata: l’avviso aspetta e compare al ritorno, e «Trascrivi» dopo non lo ripete', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Scansione</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Un testo da trascrivere</p>');
  const avvisi = await osservaAvvisi(app, { davanti: false });
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
  const quante = async () => (await avvisi()).split(RIGA).length - 1;

  const prima = seen.completions.length;
  await selezionaColMouse(page, '#t');
  await fuocoSullaPagina(app, page.url(), false);
  await expect.poll(() => seen.completions.slice(prima).map((c) => c.key).join(','), { timeout: 15_000 })
    .toContain(`${OWN_KEY},${PERSONAL_KEY}`);
  await page.waitForTimeout(7000);
  expect(await quante(), 'fuori da Filo nessuno l’ha visto').toBe(0);

  await fuocoSullaPagina(app, page.url(), true);
  await expect.poll(quante, { timeout: 8_000 }).toBe(1);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/662.1-avviso-al-ritorno.png' }).catch(() => {});
  await page.evaluate(() => window.getSelection().removeAllRanges());

  // Detto adesso, davanti agli occhi: «Trascrivi» pagata allo stesso modo resta nei dieci minuti.
  const primaT = seen.completions.length;
  await premiNellaBarra(app, 'transcribe');
  await expect(page.locator('.sn-region-overlay')).toBeVisible({ timeout: 10000 });
  await page.mouse.move(30, 100);
  await page.mouse.down();
  await page.mouse.move(300, 140, { steps: 5 });
  await page.mouse.move(500, 180, { steps: 5 });
  await page.mouse.up();
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-tr-overlay')).toBeVisible({ timeout: 30_000 });
  await expect(strato.locator('.sn-tr-overlay .sn-rinomina-rotella')).toHaveCount(0, { timeout: 30_000 });
  expect(seen.completions.slice(primaT).map((c) => c.key).slice(0, 2)).toEqual([OWN_KEY, PERSONAL_KEY]);
  await page.waitForTimeout(6000);
  expect(await quante()).toBe(1);
});

test('(Y) «Traduci la pagina» mentre si è in un’altra applicazione, con la chiave propria rifiutata: l’avviso compare al ritorno, una volta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><html lang="en"><meta charset="utf-8"><title>Article</title>'
    + '<p id="p1">The quick brown fox jumps over the lazy dog, again and again, in the morning light.</p>');
  const avvisi = await osservaAvvisi(app, { davanti: false });
  const RIGA = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
  const quante = async () => (await avvisi()).split(RIGA).length - 1;
  const prima = seen.completions.length;
  await fuocoSullaPagina(app, page.url(), false);
  await premiNellaBarra(app, 'translate');
  await expect.poll(() => seen.completions.slice(prima).some((c) => c.key === PERSONAL_KEY), { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(8000);
  expect(await quante(), 'fuori da Filo nessuno l’ha visto').toBe(0);

  await fuocoSullaPagina(app, page.url(), true);
  await expect.poll(quante, { timeout: 8_000 }).toBe(1);
  await page.waitForTimeout(6000);
  expect(await quante()).toBe(1);
});

// #662.2, #662.3: la riga del ripiego conta come detta solo in una scheda davanti agli occhi. Arrivata in una scheda
// dietro, l'avviso lo dice a chi guarda altrove; la riga conta quando la sua scheda torna davanti, e da lì l'avviso in
// attesa non esce più. Lo stesso quando la chiave cambia mentre l'avviso aspetta.
const RIGA_402 = 'OpenRouter ha rifiutato la tua chiave (il suo credito è finito): ho risposto con la chiave di Filo.';
const idScheda = (app, prefisso) => app.evaluate(({ BrowserWindow }, p) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.view.webContents.getURL().startsWith(p));
  return t ? t.id : null;
}, prefisso);
const avvisiInAttesa = (app) => app.evaluate(() => globalThis.SN_AVVISI_FUORI_POLITICA.inAttesa().map((m) => m.text));
const attiva = (shell, id) => shell.evaluate((i) => window.filoShell.tabs.activate(i), id);
const toastAdesso = (page) => page.locator('.sn-toast', { hasText: 'con la chiave di Filo' }).count();

// `bringToFront` dà il fuoco alla finestra: chi finge Filo dietro un'altra applicazione non lo chiama.
async function homeDavanti(app, shell, openTab, { finestraDavanti = true } = {}) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await newtabPage(app);
  await expect(home.locator('#input')).toBeVisible();
  await redeemWallet(openTab);
  await prepare(app);
  const idHome = await idScheda(app, 'filo://newtab');
  await attiva(shell, idHome);
  if (finestraDavanti) await home.bringToFront().catch(() => {});
  return { home, idHome };
}
const finestraColFuoco = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs && w.isFocused()));

test('(Z1) la risposta della home arriva con un’altra scheda davanti: l’avviso lo dice sulla pagina in vista, e tornati sulla home non si ripete', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  const { home, idHome } = await homeDavanti(app, shell, openTab);
  personalDelayMs = 5000;
  await home.locator('#input').fill('ciao ripiego');
  await home.locator('#sendBtn').click();
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Altrove</title><p>Una pagina qualunque.</p>');
  const avvisi = await osservaAvvisi(app);
  const quante = async () => (await avvisi()).split(RIGA_402).length - 1;
  await expect(home.locator('.dash-bubble-note')).toContainText('ho risposto con la chiave di Filo', { timeout: 30_000 });
  await expect.poll(quante, { timeout: 20_000 }).toBe(1);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/662.2-avviso-altrove.png' }).catch(() => {});

  await attiva(shell, idHome);
  await home.bringToFront().catch(() => {});
  await expect(home.locator('.dash-bubble-note')).toContainText('ho risposto con la chiave di Filo');
  await home.waitForTimeout(6000);
  expect(await avvisiInAttesa(app)).toEqual([]);
  expect(await quante()).toBe(1);
});

test('(Z2) «spiega» con la risposta pagata coi crediti di Filo arrivata dopo aver cambiato scheda: la riga lo dice nella chat accanto, a vista, senza avviso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  personalDelayMs = 5000;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Lasciata</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Una frase da spiegare dopo.</p>');
  // La spiegazione è la chat accanto (#2259), una per finestra: resta accanto anche alla scheda che si apre dopo.
  const chat = await spiegaNellaChat(app, () => page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.querySelector('#t'));
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }));
  const idLasciata = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId);
  const altra = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>In vista</title><p>Un’altra pagina.</p>');
  const avvisi = await osservaAvvisi(app);
  const quante = async () => (await avvisi()).split(RIGA_402).length - 1;
  // La risposta arriva nella chat, che sta a vista accanto alla scheda nuova: la riga lo dice una volta, lì.
  await expect(chat.locator('.dash-bubble-note').first()).toContainText(RIGA_402, { timeout: 30_000 });
  expect(await accantoAperta(app)).toBe(true);
  await altra.waitForTimeout(3000);
  expect(await quante(), 'la riga è a vista nella chat: un avviso la ripeterebbe').toBe(0);

  // Tornati sulla scheda lasciata la riga è sempre lì, e nessun avviso la ripete.
  const avvisiLasciata = await osservaAvvisi(app);
  await attiva(shell, idLasciata);
  await page.bringToFront().catch(() => {});
  await page.waitForTimeout(6000);
  await expect(chat.locator('.dash-bubble-note').first()).toContainText(RIGA_402);
  expect(await avvisiLasciata()).not.toContain('con la chiave di Filo');
});

test('(Z3) fuori da Filo con la home davanti: l’avviso aspetta; tornati sulla home la riga lo dice, e su un sito l’avviso non ricompare', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  const { home } = await homeDavanti(app, shell, openTab, { finestraDavanti: false });
  expect(await finestraColFuoco(app), 'qui la finestra non ha il fuoco: lo finge la pagina').toBe(false);
  // Il fuoco finto di Playwright va tolto alla home e al suo content script, che prenderebbe l'avviso.
  await home.evaluate(() => { Document.prototype.hasFocus = () => false; });
  await fuocoSullaPagina(app, home.url(), false);
  await home.locator('#input').fill('ciao ripiego');
  await home.locator('#sendBtn').click();
  await expect(home.locator('.dash-bubble-note')).toContainText('ho risposto con la chiave di Filo', { timeout: 30_000 });
  await expect.poll(() => avvisiInAttesa(app), { timeout: 20_000 }).toContain(RIGA_402);

  const avvisiHome = await osservaAvvisi(app, { davanti: false });
  await home.evaluate(() => { Document.prototype.hasFocus = () => true; window.dispatchEvent(new Event('focus')); });
  await fuocoSullaPagina(app, home.url(), true);
  await expect.poll(() => avvisiInAttesa(app), { timeout: 8_000 }).toEqual([]);
  await home.waitForTimeout(1500);
  expect(await avvisiHome(), 'la riga sotto la risposta l’ha già detto').not.toContain('con la chiave di Filo');

  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Dopo</title><p>Un sito qualunque.</p>');
  const avvisi = await osservaAvvisi(app);
  await page.waitForTimeout(6000);
  expect(await avvisi()).not.toContain('con la chiave di Filo');
  expect(await toastAdesso(page)).toBe(0);
});

test('(Z4) l’avviso del ripiego aspetta e la chiave cambia nelle Impostazioni: tornati sulla pagina non esce', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  ownKeyStatus = 402;
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await redeemWallet(openTab);
  await prepare(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Aspetta</title>'
    + '<p id="t" style="font:28px sans-serif;margin:120px 40px">Un testo da spiegare</p>');
  const idSito = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId);
  const avvisi = await osservaAvvisi(app, { davanti: false });
  const prima = seen.completions.length;
  await selezionaColMouse(page, '#t');
  await fuocoSullaPagina(app, page.url(), false);
  await expect.poll(() => seen.completions.slice(prima).map((c) => c.key).join(','), { timeout: 15_000 })
    .toContain(`${OWN_KEY},${PERSONAL_KEY}`);
  await expect.poll(() => avvisiInAttesa(app), { timeout: 20_000 }).toContain(RIGA_402);
  await page.evaluate(() => window.getSelection().removeAllRanges());

  const options = await openTab('filo://options/options.html');
  await expect(options.locator('#apiKey')).toBeVisible({ timeout: 10_000 });
  await options.fill('#apiKey', 'sk-or-v1-new-key-777777');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).apiKeys.openrouter), { timeout: 10_000 })
    .toBe('sk-or-v1-new-key-777777');
  await expect.poll(() => avvisiInAttesa(app), { timeout: 8_000 }).toEqual([]);

  await attiva(shell, idSito);
  await fuocoSullaPagina(app, page.url(), true);
  await page.waitForTimeout(6000);
  expect(await avvisi()).not.toContain('con la chiave di Filo');
  expect(await toastAdesso(page)).toBe(0);
});

// ── Il registro d'uso (#1601) ────────────────────────────────────────────────
// Il commit su wallet-usage è atomico: una riga che la regola rifiuta faceva respingere il lotto intero, e la coda
// lo ritentava ogni 30 secondi per sempre. Le righe si mettono in coda come le lascia una chiusura di Filo, e la
// coda si rilegge come all'avvio.
async function righeInCoda(app, righe) {
  await app.evaluate(async (_, rr) => {
    const W = globalThis.SN_WALLET;
    await globalThis.SN_STORAGE.setRaw('walletUsageQueue', rr.map((r) => W.usageRow({ model: 'deepseek-flash', servedBy: 'Fake', usage: { promptTokens: 3, completionTokens: 2 }, costUsd: 0.0001, credits: 0.2, ...r })));
    await globalThis.SN_WALLET_MAIN.rileggiCodaPerTest();
  }, righe);
}
const statoRegistro = (app) => app.evaluate(() => globalThis.SN_WALLET_MAIN.usageLogStatus());
const azioniArrivate = () => seen.commits.flatMap((c) => c.writes.map((w) => w.update.fields.action.stringValue));

test('(V) una riga che il server rifiuta non ferma il registro: le buone arrivano, le altre escono dalla coda e si contano', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await redeemWallet(openTab);
  await prepare(app);
  await righeInCoda(app, [
    { pseudonym: PSEUDONYM, action: 'PROVA_1' },
    { pseudonym: PSEUDONYM, action: 'PROVA_2' },
    { pseudonym: '0000000000000000', action: 'DI_UN_ALTRA_IDENTITA' },
    { pseudonym: PSEUDONYM, action: AZIONE_RIFIUTATA },
    { pseudonym: PSEUDONYM, action: 'PROVA_3' },
  ]);
  await app.evaluate(() => globalThis.SN_WALLET_MAIN.flush());

  // SUCCESSO: le tre buone sono sul server, una volta sola ciascuna.
  await expect.poll(() => azioniArrivate().sort(), { timeout: 20_000 }).toEqual(['PROVA_1', 'PROVA_2', 'PROVA_3']);
  // Quella di un'altra identità non parte nemmeno; quella rifiutata è stata provata ed è uscita.
  expect(seen.commitRifiutati.flatMap((c) => c.writes.map((w) => w.update.fields.pseudonym.stringValue))).not.toContain('0000000000000000');
  const stato = await statoRegistro(app);
  expect(stato).toMatchObject({ pending: 0, written: 3, discarded: 2, discardedBy: { altra_identita: 1, rifiutata: 1 }, lastError: '' });
  expect(stato.lastDiscardReason).toMatch(/403/);
  expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('walletUsageQueue', null))).toBeNull();
  // Niente resta da ritentare: un altro giro non manda niente.
  const commitPrima = seen.commits.length + seen.commitRifiutati.length;
  await app.evaluate(() => globalThis.SN_WALLET_MAIN.flush());
  expect(seen.commits.length + seen.commitRifiutati.length).toBe(commitPrima);
});

test('(W) la chiave personale di un altro portafoglio: il 403 non si ripete, e una chiave nuova rimette in moto il registro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await redeemWallet(openTab);
  await prepare(app);
  const DA_FILO = { tab: { id: 8, url: 'filo://credits/credits.html' }, url: 'filo://credits/credits.html' };

  // Il server lega a questa identità un portafoglio con un altro pseudonimo.
  serverPseudonym = 'fedcba9876543210';
  await app.evaluate(async (_, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'wallet_state' }, s), DA_FILO);

  // Un consumo adesso: il server lo rifiuta, e la coda non lo ritenta.
  const consumo = (azione) => app.evaluate((_, a) => globalThis.SN_WALLET_MAIN.recordUsage({ action: a, model: 'deepseek-flash', servedBy: 'Fake', usage: { keySource: 'personal', promptTokens: 4, completionTokens: 1, costUsd: 0.0002 } }), azione);
  await consumo('PRIMA_DELLA_CHIAVE_NUOVA');
  await app.evaluate(() => globalThis.SN_WALLET_MAIN.flush());
  await expect.poll(async () => (await statoRegistro(app)).discardedBy.rifiutata, { timeout: 15_000 }).toBe(1);
  expect((await statoRegistro(app)).pending).toBe(0);

  // Una nuova chiave: è del portafoglio giusto, e da qui i consumi arrivano.
  const nuova = await app.evaluate(async (_, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'wallet_reissue' }, s), DA_FILO);
  expect(nuova.ok, JSON.stringify(nuova)).toBe(true);
  await consumo('DOPO_LA_CHIAVE_NUOVA');
  await app.evaluate(() => globalThis.SN_WALLET_MAIN.flush());
  await expect.poll(azioniArrivate, { timeout: 15_000 }).toEqual(['DOPO_LA_CHIAVE_NUOVA']);
  expect(seen.commits[0].writes[0].update.fields.pseudonym.stringValue).toBe('fedcba9876543210');
});
