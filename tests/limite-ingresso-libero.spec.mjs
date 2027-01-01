// #3148 — entrare senza invito e il limite della settimana, visti da chi usa Filo.
//   (1) profilo nuovo e server che dà il posto: la chat risponde senza che l'utente inserisca niente;
//   (2) server al completo: la frase della lista con la posizione; al posto arrivato l'avviso, e la chat risponde;
//   (3) dalla lista d'attesa un codice dell'owner accende Filo;
//   (4) un 402 della chiave personale: la frase del limite col giorno vero in chat e nella spiegazione del tasto destro,
//       e dopo l'azzeramento (orologio spostato) la richiesta riparte da sola;
//   (5) al 92% l'avviso della modalità leggera, una volta;
//   (6) chi torna dopo una pausa (chiave spenta, posto liberato, #3460): la stessa domanda risponde con la chiave nuova;
//   (7) al completo legge perché, e il posto dopo arriva da solo;
//   (8) accesso sospeso: la frase, niente chiave nuova, e riacceso Filo risponde;
//   (9) con una chiave propria il posto non si richiede finché non serve;
//   (10) persa la chiave, un «fra poco» del server non costa un giorno senza Filo (#1503);
//   (11) server dei posti giù: lo dice senza parlare di chiave sbagliata, e tornato su Riprova risponde subito (#3460.1);
//   (12) la chiave nuova si è persa per strada: la domanda dopo ne prende un'altra e risponde;
//   (13) all'avvio dopo la pausa il posto è già richiesto prima della prima domanda;
//   (14) tolta la chiave propria, il posto di Filo si ritrova.
// Un HTTP locale finge identità, funzioni wallet* (FILO_FUNCTIONS_BASE) e OpenRouter (fetch del main ridiretto, come in
// ripiego-crediti.spec.mjs). FILO_TEST_INGRESSO_LIBERO accende l'ingresso libero, spento nelle prove senza server finto.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { confirmText, clickConfirm } from './helpers/confirm.mjs';
import { spiaAvvisiDellaBarra, finestraDavanti } from './helpers/avvisiDellaBarra.mjs';

const PERSONAL_KEY = 'sk-or-v1-test-personal';
const NUOVA_KEY = 'sk-or-v1-test-personal-nuova';
const OWN_KEY = 'sk-or-v1-test-propria';
const PSEUDONYM = 'abcdef0123456789';
const CODICE = 'ABCDEFGH';

let server;
let base = '';
const seen = { redeems: [], states: 0, completions: [], keyReads: [], reissues: 0 };
let chiaveViva = PERSONAL_KEY; // la chiave personale che OpenRouter accetta; '' = spenta
let sospeso = false;       // la chiave l'ha spenta l'owner
let propriaBuona = true;   // OpenRouter accetta la chiave propria
let postoLibero = true;   // walletRedeem {} dà il posto
let promosso = false;      // in lista, il posto è arrivato (chiaveDaRitirare)
let dentro = false;        // la chiave è stata consegnata
let limite402 = false;     // OpenRouter rifiuta la chiave personale col limite della settimana
let restoSettimana = 8;    // limit_remaining su 11 $
let noAllaNuova = null;    // i no di walletReissue in ordine, poi la chiave; null = non la dà mai
let postiGiu = false;      // le funzioni wallet* rispondono 503
let attesaIdentita = null; // una promessa: finché non si scioglie l'app non ha un'identità, e l'avvio aspetta

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
const base0 = { configured: true, sogliaLeggera: 90, frenoComune: { acceso: false, fino: null } };

test.use({ envInPiu: { FILO_TEST_INGRESSO_LIBERO: '1', FILO_TEST_RICONTROLLO_MS: '2000' } });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      const url = req.url.split('?')[0];
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp' && attesaIdentita) await attesaIdentita;
      if (postiGiu && url.startsWith('/wallet')) return json(res, 503, { error: { message: 'giù' } });
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'anon-refresh', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'anon-refresh', expires_in: '3600', user_id: 'anon-uid-1' });
      if (url === '/walletPendingInvite') return json(res, 200, { result: { status: 'none' } });
      if (url === '/walletState') {
        seen.states += 1;
        if (sospeso) return json(res, 200, { result: { ...base0, posto: 'si', hasWallet: true, disabled: true, pseudonym: PSEUDONYM } });
        if (dentro) return json(res, 200, { result: { ...base0, posto: 'si', hasWallet: true, pseudonym: PSEUDONYM } });
        if (promosso) return json(res, 200, { result: { ...base0, posto: 'si', hasWallet: false, chiaveDaRitirare: true } });
        if (!postoLibero) return json(res, 200, { result: { ...base0, posto: 'attesa', hasWallet: false, posizione: 3, motivo: 'pieno' } });
        return json(res, 200, { result: { ...base0, posto: 'no', hasWallet: false } });
      }
      if (url === '/walletRedeem') {
        const code = String((body.data && body.data.code) || '');
        seen.redeems.push(code);
        const consegna = () => { dentro = true; return json(res, 200, { result: { status: 'ok', key: chiaveViva, pseudonym: PSEUDONYM } }); };
        if (sospeso) return json(res, 200, { result: { status: 'disabled' } });
        if (code) return code === CODICE ? consegna() : json(res, 200, { result: { status: 'invalid_code' } });
        if (dentro) return json(res, 200, { result: { status: 'already_in' } });
        if (postoLibero || promosso) return consegna();
        return json(res, 200, { result: { status: 'attesa', posizione: 3, motivo: 'pieno' } });
      }
      if (url === '/walletReissue') {
        seen.reissues += 1;
        if (noAllaNuova && !noAllaNuova.length) return json(res, 200, { result: { status: 'ok', key: chiaveViva, pseudonym: PSEUDONYM } });
        return json(res, 200, { result: { status: sospeso ? 'disabled' : (noAllaNuova ? noAllaNuova.shift() : 'provider_error') } });
      }
      if (url === '/api/v1/key') {
        seen.keyReads.push(bearer);
        if (!chiaveViva || bearer !== chiaveViva) return json(res, 401, { error: { message: 'User not found.' } });
        return json(res, 200, { data: { label: 'filo', limit: 11, limit_remaining: limite402 ? 0 : restoSettimana, limit_reset: 'weekly', usage: 3 } });
      }
      if (url === '/api/v1/chat/completions') {
        const msgs = Array.isArray(body.messages) ? body.messages : [];
        // Il saluto della home non è una chiamata di queste prove.
        if (JSON.stringify(msgs).includes('preparare la dashboard')) { req.socket.destroy(); return; }
        seen.completions.push({ key: bearer, stream: body.stream === true });
        if (!(bearer === OWN_KEY ? propriaBuona : chiaveViva && bearer === chiaveViva)) return json(res, 401, { error: { message: 'User not found.', code: 401 } });
        if (limite402) return json(res, 402, { error: { message: 'Key limit exceeded', code: 402 } });
        if (body.stream !== true) {
          return json(res, 200, { id: 'gen-1', provider: 'Fake', choices: [{ message: { content: 'RISPOSTA-OK spiegata.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 5, cost: 0.0002 } });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'gen-1', provider: 'Fake', choices: [{ delta: { content: 'RISPOSTA-OK dalla chat.' } }] })}\n\n`);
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
  Object.assign(seen, { redeems: [], states: 0, completions: [], keyReads: [], reissues: 0 });
  chiaveViva = PERSONAL_KEY;
  sospeso = false;
  propriaBuona = true;
  postoLibero = true;
  promosso = false;
  dentro = false;
  limite402 = false;
  restoSettimana = 8;
  noAllaNuova = null;
  postiGiu = false;
  attesaIdentita = null;
});

// OpenRouter ha l'indirizzo scritto nel codice: nel main il `fetch` lo ridirige qui. Nessuna chiave di fabbrica: risponde
// solo la chiave personale, e solo se Filo l'ha avuta.
async function prepara(app) {
  await app.evaluate((_, b) => {
    if (!globalThis.__filoFetchVero) {
      const vero = globalThis.fetch;
      globalThis.__filoFetchVero = vero;
      globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/openrouter\.ai/, b), init);
    }
    const D = globalThis.__filoDefaults;
    const orig = globalThis.__filoDefaultsOrigGet || D.get;
    globalThis.__filoDefaultsOrigGet = orig;
    D.get = () => ({ ...orig(), apiKeys: {} });
  }, base);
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

// La bolla di QUESTA domanda: con `.last()` la risposta di prima passerebbe per quella nuova.
async function chiedi(pagina, testo) {
  const bolle = pagina.locator('.dash-bubble-filo');
  const prima = await bolle.count();
  await pagina.locator('#input').fill(testo);
  await pagina.locator('#sendBtn').click();
  return bolle.nth(prima);
}

const posto = (app) => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto());

test('(1) profilo nuovo e posto libero: la chat risponde senza che l’utente inserisca niente', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  expect(seen.redeems, 'il posto si chiede senza codice').toEqual(['']);
  const t0 = Date.now();
  const bolla = await chiedi(h, 'ciao');
  await expect(bolla).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  console.log(`[misura] risposta della chat dopo l'ingresso: ${Date.now() - t0} ms`);
  expect(seen.completions.some((c) => c.key === PERSONAL_KEY)).toBe(true);
  // Nessuna schermata: la home non ha mostrato riquadri d'ingresso.
  expect(await confirmText(h)).toBe('');
});

test('(2) al completo: la frase con la posizione, poi il posto arriva da solo con l’avviso e la chat risponde', async ({ app, shell }) => {
  test.setTimeout(120_000);
  postoLibero = false;
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  // La frase, una volta, in chiaro, con la posizione e la strada della chiave propria: è il messaggio della home, e
  // nessun riquadro sopra la ripete.
  const FRASE = 'Filo è al completo in questo periodo: sei in lista (posizione 3), ti avviso appena c\'è posto. Intanto puoi usare una tua chiave.';
  await expect(h.getByText(FRASE)).toHaveCount(1, { timeout: 30_000 });
  await expect(h.getByText(FRASE)).toBeVisible();
  await expect.poll(() => app.evaluate(() => globalThis.SN_INGRESSO_MAIN.posto().detta)).toBe(true);
  expect(await confirmText(h)).toBe('');
  await h.screenshot({ path: 'tests/.shots/3148-lista-attesa.png' }).catch(() => {});
  expect(await posto(app)).toMatchObject({ stato: 'attesa', posizione: 3 });

  // Chi scrive alla chat intanto sa perché Filo non risponde, e dove sta la sua chiave.
  const bolla = await chiedi(h, 'ci sei?');
  await expect(bolla).toContainText('sei in lista (posizione 3)', { timeout: 15_000 });

  // Si libera un posto: il ricontrollo (accorciato a 2 s nelle prove) lo ritira e avvisa.
  const statiPrima = seen.states;
  promosso = true;
  await expect.poll(() => confirmText(h), { timeout: 30_000 }).toContain('C’è posto: Filo è pronto.');
  expect(seen.states).toBeGreaterThan(statiPrima);
  expect(seen.redeems.filter((c) => c === '').length, 'la chiave si ritira con un riscatto senza codice').toBeGreaterThanOrEqual(2);
  await h.screenshot({ path: 'tests/.shots/3148-posto-arrivato.png' }).catch(() => {});
  await clickConfirm(h, 'ok');
  const risposta = await chiedi(h, 'adesso?');
  await expect(risposta).toContainText('RISPOSTA-OK', { timeout: 30_000 });
});

test('(3) dalla lista d’attesa, il codice dell’owner accende Filo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  postoLibero = false;
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('attesa');
  const crediti = await openTab('filo://credits/credits.html');
  await expect(crediti.locator('#redeemForm')).toBeVisible({ timeout: 15_000 });
  await crediti.fill('#inviteCode', 'https://filo.red/i/abcdefgh');
  await crediti.click('#redeemBtn');
  await expect(crediti.locator('#redeemMsg')).toContainText('Filo è pronto', { timeout: 15_000 });
  await expect(crediti.locator('#redeemMsg')).not.toContainText('crediti');
  expect(seen.redeems).toContain(CODICE);
  expect((await posto(app)).stato).toBe('ok');
  const h = await home(app);
  await h.bringToFront();
  // Il riquadro della lista, se la home l'ha mostrato mentre si aspettava, lo chiude l'utente.
  if (await confirmText(h)) await clickConfirm(h, 'cancel');
  const risposta = await chiedi(h, 'eccomi');
  await expect(risposta).toContainText('RISPOSTA-OK', { timeout: 30_000 });
});

test('(4) limite raggiunto: la frase col giorno vero in chat e nella spiegazione; dopo lunedì la richiesta riparte', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  limite402 = true;
  const giorno = await app.evaluate(() => {
    const L = globalThis.SN_LIMITE_SETTIMANALE;
    const ora = globalThis.SN_LIMITE_MAIN.ora();
    return L.quando(L.prossimoAzzeramento(ora), ora).testo;
  });
  const frase = `Hai raggiunto il limite di questa settimana. Si riparte ${giorno}.`;

  const bolla = await chiedi(h, 'ciao');
  await expect(bolla).toContainText(frase, { timeout: 30_000 });
  await expect(bolla).toContainText('tua chiave OpenRouter');
  await expect(bolla).not.toContainText('crediti');
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().stato), { timeout: 10_000 }).toBe('limite');

  // La stessa frase nella spiegazione del tasto destro su una parola.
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
  // Oltre il 90% la modalità leggera è accesa: la spiegazione non si prepara da sola e parte al clic.
  await sezione.locator('.sn-menu-inline-chiedi-tasto').click({ timeout: 15_000 });
  await expect(sezione).toContainText(`limite di questa settimana. Si riparte ${giorno}.`, { timeout: 30_000 });
  await pagina.keyboard.press('Escape');

  // Lunedì: OpenRouter ha azzerato, e l'app non tiene nessun blocco suo.
  limite402 = false;
  await app.evaluate(() => {
    const M = globalThis.SN_LIMITE_MAIN;
    const L = globalThis.SN_LIMITE_SETTIMANALE;
    M.spostaOrologioPerTest(L.prossimoAzzeramento(M.ora()) + 60_000 - Date.now());
  });
  expect(await app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().stato)).not.toBe('limite');
  await h.bringToFront();
  const dopo = await chiedi(h, 'e adesso?');
  await expect(dopo).toContainText('RISPOSTA-OK', { timeout: 30_000 });
});

test('(5) al 92% della settimana l’avviso della modalità leggera arriva una volta, col giorno', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().stato), { timeout: 15_000 }).toBe('normale');
  const pagina = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Qui</title><p>qui</p>');
  // L'avviso è di Filo: sta nella barra della finestra davanti, non nella pagina (#1509).
  await finestraDavanti(app, true);
  const barra = await spiaAvvisiDellaBarra(app);
  const leggere = async () => (await barra.testi()).filter((t) => t.includes('modello più leggero'));
  restoSettimana = 0.88; // 92% di 11 $
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  expect(await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggeraAdesso())).toBe(true);
  const giorno = await app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().giorno);
  await expect.poll(async () => (await leggere()).length, { timeout: 15_000 }).toBe(1);
  expect((await leggere())[0]).toContain(`Fino a ${giorno} rispondo con un modello più leggero.`);
  // Una lettura dopo, sempre al 92%: nessun secondo avviso.
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  await pagina.waitForTimeout(1500);
  expect(await leggere()).toHaveLength(1);
  await expect(pagina.locator('.sn-toast', { hasText: 'modello più leggero' })).toHaveCount(0);
  const stato = await app.evaluate(() => globalThis.SN_LIMITE_MAIN.perLePagine());
  expect(stato).toMatchObject({ stato: 'leggera', testoPercentuale: '92%', leggera: { accesa: true, perche: 'soglia' } });
});

// Dentro da prima, con la prima chiave già letta: da qui ogni prova cambia cosa risponde OpenRouter a quella chiave.
async function giaDentro(app, shell) {
  await prepara(app);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const h = await home(app);
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 20_000 }).toBe('ok');
  await expect.poll(() => app.evaluate(() => globalThis.SN_LIMITE_MAIN.stato().stato), { timeout: 15_000 }).toBe('normale');
  return h;
}
// Il giro del server: posto fermo liberato, chiave spenta.
function postoLiberato({ nuova = '' } = {}) { dentro = false; chiaveViva = nuova; }

const RITORNO = 'Non usavi Filo da un po’ e il tuo posto si è liberato: sei in lista (posizione 3), ti avviso appena c\'è posto. Intanto puoi usare una tua chiave.';
const SOSPESO = 'L’accesso di questa installazione è stato sospeso da chi gestisce Filo. Intanto puoi usare una tua chiave OpenRouter.';

async function fotografa(pagina, nome) {
  for (const tema of ['light', 'dark']) {
    await pagina.evaluate((t) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await pagina.waitForTimeout(600);
    await pagina.screenshot({ path: `tests/.shots/3460-${nome}-${tema}.png` }).catch(() => {});
  }
}

test('(6) chi torna dopo una pausa e trova posto: la stessa domanda risponde, con la chiave nuova', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await giaDentro(app, shell);
  postoLiberato({ nuova: NUOVA_KEY });
  const t0 = Date.now();
  const bolla = await chiedi(h, 'sono tornato');
  await expect(bolla).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  console.log(`[misura] risposta al ritorno, col posto richiesto in mezzo: ${Date.now() - t0} ms`);
  expect(seen.redeems, 'un posto solo, chiesto senza codice').toEqual(['', '']);
  expect(seen.completions.map((c) => c.key)).toContain(PERSONAL_KEY);
  expect(seen.completions.at(-1).key).toBe(NUOVA_KEY);
  // La domanda dopo parte già con la chiave nuova.
  seen.completions.length = 0;
  await expect(await chiedi(h, 'e ancora?')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect([...new Set(seen.completions.map((c) => c.key))]).toEqual([NUOVA_KEY]);
});

test('(7) chi torna e trova pieno: legge perché, in chat e nella pagina dell’uso, poi il posto arriva da solo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const h = await giaDentro(app, shell);
  postoLibero = false;
  postoLiberato();
  await expect(await chiedi(h, 'sono tornato')).toContainText(RITORNO, { timeout: 30_000 });
  const uso = await openTab('filo://credits/credits.html');
  await expect(uso.locator('#stato')).toHaveText(RITORNO, { timeout: 15_000 });
  await expect(uso.locator('#redeemForm')).toBeVisible();
  await expect(uso.locator('#misura')).toBeHidden();
  await fotografa(uso, 'uso-ritorno');

  chiaveViva = NUOVA_KEY;
  promosso = true;
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 30_000 }).toBe('ok');
  await expect(uso.locator('#redeemForm')).toBeHidden({ timeout: 15_000 });
  await expect(uso.locator('#misura')).toBeVisible();
  await h.bringToFront();
  if (await confirmText(h)) await clickConfirm(h, 'ok');
  await expect(await chiedi(h, 'adesso?')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
});

test('(8) accesso sospeso: lo dice, non chiede una chiave nuova, e riacceso risponde di nuovo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const h = await giaDentro(app, shell);
  sospeso = true;
  chiaveViva = '';
  await expect(await chiedi(h, 'ciao')).toContainText(SOSPESO, { timeout: 30_000 });
  const uso = await openTab('filo://credits/credits.html');
  await expect(uso.locator('#stato')).toHaveText(SOSPESO, { timeout: 15_000 });
  await expect(uso.locator('#redeemForm')).toBeHidden();
  await expect(uso.locator('#misura')).toBeHidden();
  await fotografa(uso, 'uso-sospeso');
  expect(seen.redeems).toEqual(['']);
  expect(seen.reissues).toBe(0);

  // L'owner riaccende la stessa chiave: riletta la settimana, la pagina e la chat tornano normali.
  sospeso = false;
  chiaveViva = PERSONAL_KEY;
  await uso.reload();
  await expect(uso.locator('#misura')).toBeVisible({ timeout: 15_000 });
  await expect(uso.locator('#stato')).not.toContainText('sospeso');
  await h.bringToFront();
  await expect(await chiedi(h, 'e adesso?')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
});

test('(9) con una chiave propria il posto liberato non si richiede; quando la propria è rifiutata sì, e la risposta arriva', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const h = await giaDentro(app, shell);
  await app.evaluate(async (_, k) => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } });
    await globalThis.SN_LIMITE_MAIN.chiavePropriaCambiata();
  }, OWN_KEY);
  postoLiberato({ nuova: NUOVA_KEY });
  await app.evaluate(() => globalThis.SN_LIMITE_MAIN.leggi({ forza: true }));
  await expect(await chiedi(h, 'ciao')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(seen.redeems, 'nessun posto preso per niente').toEqual(['']);
  propriaBuona = false;
  await expect(await chiedi(h, 'e adesso?')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(seen.redeems).toEqual(['', '']);
  expect(seen.completions.at(-1).key).toBe(NUOVA_KEY);
});

test('(10) chiave persa sul computer e server che dice «fra poco»: Filo la richiede da solo e torna a rispondere, senza aspettare un giorno', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await giaDentro(app, shell);
  chiaveViva = NUOVA_KEY;
  noAllaNuova = ['busy', 'too_soon', 'conflict'];
  await app.evaluate(() => {
    const path = process.getBuiltinModule('path');
    const req = process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/wallet-store').metteDaParte();
    globalThis.SN_INGRESSO_MAIN.ricontrolla();
  });
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 10_000 }).toBe('prepara');
  await expect.poll(() => posto(app).then((p) => p.stato), { timeout: 30_000 }).toBe('ok');
  expect(seen.reissues, 'i tre no e la chiave').toBe(4);
  await expect(await chiedi(h, 'ci sei?')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(seen.completions.at(-1).key).toBe(NUOVA_KEY);
});

test('(11) chi torna mentre il server dei posti non risponde: lo legge, e appena torna su Riprova risponde', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const h = await giaDentro(app, shell);
  postoLiberato({ nuova: NUOVA_KEY });
  postiGiu = true;
  const bolla = await chiedi(h, 'sono tornato');
  await expect(bolla).toContainText('Adesso Filo non riesce a richiedere il tuo posto: riprova fra poco.', { timeout: 30_000 });
  await expect(bolla).not.toContainText(/chiave API|rifiutato/);
  await h.screenshot({ path: 'tests/.shots/3460-1-server-giu.png' }).catch(() => {});
  postiGiu = false;
  await bolla.getByRole('button', { name: 'Riprova' }).click();
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(seen.completions.at(-1).key).toBe(NUOVA_KEY);
});

test('(12) la chiave nuova si è persa per strada: la domanda dopo ne chiede un’altra e risponde', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await giaDentro(app, shell);
  chiaveViva = NUOVA_KEY; // il server l'ha data e segnata come consegnata: qui c'è ancora quella di prima
  noAllaNuova = [];
  await expect(await chiedi(h, 'sono tornato')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(seen.reissues).toBe(1);
  expect(seen.completions.at(-1).key).toBe(NUOVA_KEY);

  // Persa di nuovo nello stesso giorno: non se ne chiede un'altra, e la frase dice da che ora si può.
  chiaveViva = 'sk-or-v1-test-personal-terza';
  await expect(await chiedi(h, 'e adesso?')).toContainText(/non riesce a richiedere il tuo posto: riprova (domani )?dopo le \d\d:\d\d\./, { timeout: 30_000 });
  expect(seen.reissues).toBe(1);
});

test.describe('avvio dopo la pausa', () => {
let apriIdentita = () => {};
// Prima che l'app parta: l'avvio aspetta l'identità, e intanto la prova mette in casa la chiave di prima.
test.beforeEach(() => { attesaIdentita = new Promise((r) => { apriIdentita = r; }); });
test('(13) all’avvio dopo la pausa Filo richiede il posto da solo, prima della prima domanda', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate((_, k) => {
    const path = process.getBuiltinModule('path');
    const req = process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/wallet-store').save({ key: k, pseudonym: 'abcdef0123456789' });
  }, PERSONAL_KEY);
  expect(seen.redeems, 'l’avvio non è ancora arrivato al posto').toEqual([]);
  chiaveViva = NUOVA_KEY;
  apriIdentita();
  await expect.poll(() => seen.redeems, { timeout: 30_000 }).toEqual(['']);
  await expect.poll(() => seen.keyReads.at(-1), { timeout: 15_000 }).toBe(NUOVA_KEY);
  expect(seen.keyReads[0]).toBe(PERSONAL_KEY);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  seen.completions.length = 0;
  await expect(await chiedi(await home(app), 'sono tornato')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect([...new Set(seen.completions.map((c) => c.key))]).toEqual([NUOVA_KEY]);
});
});

test('(14) chiave propria e posto perso: la pagina dell’uso non mostra una settimana; tolta la propria, il posto di Filo si ritrova', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const h = await giaDentro(app, shell);
  await app.evaluate(async (_, k) => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } });
    await globalThis.SN_LIMITE_MAIN.chiavePropriaCambiata();
  }, OWN_KEY);
  postoLiberato({ nuova: NUOVA_KEY });
  const uso = await openTab('filo://credits/credits.html');
  await expect(uso.locator('#stato')).toContainText('Rispondo con la tua chiave OpenRouter', { timeout: 15_000 });
  await expect(uso.locator('#misura')).toBeHidden();
  await expect(uso.locator('#riprova')).toBeHidden();
  expect(seen.redeems).toEqual(['']);

  await uso.locator('#ownKeyRemoveBtn').click();
  await uso.locator('#ownKeyRemoveYes').click();
  await expect(uso.locator('#misura')).toBeVisible({ timeout: 15_000 });
  await expect(uso.locator('#percentuale')).toHaveText('27%', { timeout: 15_000 });
  expect(seen.redeems).toEqual(['', '']);
  await h.bringToFront();
  await expect(await chiedi(h, 'ciao')).toContainText('RISPOSTA-OK', { timeout: 30_000 });
  expect(seen.completions.at(-1).key).toBe(NUOVA_KEY);
});
