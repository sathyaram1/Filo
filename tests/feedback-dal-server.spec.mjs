// L'ingresso dei feedback dal server (#1400, #1440): una segnalazione parte dalla funzione del server con l'identità
// dell'installazione, il numero lo dà lui, e chi l'ha mandata la vede «in coda» e la ritira. Finto è solo il server
// (HTTP locale) e il database, che qui respinge ogni scrittura diretta come le regole vere.

import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, CONFIRM_HOST } from './helpers/confirm.mjs';

const BACHECA = 'filo://board/board.html';
const CIFRATO = /^FENC1:/;

let server;
let visti;
let rispondi;

const json = (res, stato, corpo) => {
  res.writeHead(stato, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(corpo));
};

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let grezzo = '';
    req.on('data', (c) => { grezzo += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'r', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'r', expires_in: '3600', user_id: 'anon-uid-1' });
      const nome = url.slice(1);
      if (nome !== 'feedbackSubmit' && nome !== 'feedbackRitira') return json(res, 404, { error: { message: 'non qui' } });
      const data = JSON.parse(grezzo || '{}').data || {};
      visti.push({ nome, auth: req.headers.authorization || '', data });
      const r = rispondi[nome](data);
      if (r === 'giu') { res.destroy(); return; }
      json(res, 200, { result: r });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test.beforeEach(async ({ app }) => {
  visti = [];
  rispondi = {
    feedbackSubmit: (d) => ({ ok: true, stato: 'in_coda', id: d.id, num: 4321 }),
    feedbackRitira: () => ({ ok: true, stato: 'ritirata' }),
  };
  await app.evaluate(() => {
    globalThis.__scrittureDirette = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (!u.includes('firestore.googleapis.com')) return vero(url, opts);
      const legge = !opts.method || opts.method === 'GET' || u.includes(':runQuery') || u.includes(':batchGet');
      if (!legge) globalThis.__scrittureDirette.push(`${opts.method} ${u.split('?')[0]}`);
      return new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }), { status: legge ? 404 : 403 });
    };
  });
});

const invii = () => visti.filter((v) => v.nome === 'feedbackSubmit');
const ritiri = () => visti.filter((v) => v.nome === 'feedbackRitira');
const righe = (bacheca) => bacheca.locator('#bdMie .bd-mia');

async function mandaDalRiquadro(page, testo) {
  await expect.poll(() => page.evaluate(() => typeof window.SN_FEEDBACK_UI?.open)).toBe('function');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill(testo);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 8_000 });
}

test('dal riquadro arriva alla funzione del server e in Bacheca si legge col numero che ha dato lui', async ({ app, openTab }) => {
  const bacheca = await openTab(BACHECA);
  const t0 = Date.now();
  await mandaDalRiquadro(bacheca, 'Il tasto Salva non fa niente');
  const riga = righe(bacheca).first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  console.log(`[1400] dal clic su Invia a «in coda»: ${Date.now() - t0} ms`);
  await expect(riga.locator('.bd-mia-titolo')).toHaveText(/^#4321 /);

  expect(invii()).toHaveLength(1);
  const { auth, data } = invii()[0];
  expect(auth, 'parte con l\'identità dell\'installazione').toBe('Bearer anon-id-token');
  expect(data.text).toMatch(CIFRATO);
  expect(data.macchina === undefined || /^[0-9a-f]{64}$/.test(data.macchina)).toBe(true);
  // #1440: chi manda non sceglie il numero né la propria identità.
  for (const campo of ['seq', 'subSeq', 'num', 'authUid', 'senderProof']) expect(data).not.toHaveProperty(campo);
  expect(await app.evaluate(() => globalThis.__scrittureDirette), 'niente va più al database direttamente').toEqual([]);
});

test('anche quella scritta da Filo in chat passa dalla funzione', async ({ app, openTab }) => {
  const home = await openTab('filo://newtab/');
  await home.evaluate(() => window.SN_SIDEBAR.open());
  await home.evaluate(() => {
    window.__filoSidebarTest.runFiloAction({ type: 'INVIA_FEEDBACK', testo: 'Lo schermo intero lascia la barra in alto', titolo: 'Schermo intero' });
  });
  await expect(home.locator(CONFIRM_HOST)).toBeVisible();
  await clickConfirm(home, 'ok');
  await expect.poll(() => invii().length, { timeout: 20_000 }).toBe(1);
  expect(invii()[0].data.text).toMatch(CIFRATO);
  const bacheca = await openTab(BACHECA);
  await expect(righe(bacheca).first().locator('.bd-mia-titolo')).toHaveText('#4321 Schermo intero');
  expect(await app.evaluate(() => globalThis.__scrittureDirette)).toEqual([]);
});

test('ritirata dalla riga: il primo clic chiede, il secondo la ferma sul server e la riga dice «ritirata»', async ({ openTab }) => {
  const bacheca = await openTab(BACHECA);
  await mandaDalRiquadro(bacheca, 'Mandata per sbaglio');
  const riga = righe(bacheca).first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  await riga.locator('.bd-mia-testa').click();
  const ritira = riga.locator('.bd-mia-ritira');
  await expect(ritira).toHaveText('Ritira');
  await bacheca.screenshot({ path: 'tests/.shots/ritiro-prima.png' });
  await ritira.click();
  await expect(ritira).toHaveText('Confermi?');
  expect(ritiri(), 'finché non conferma non è successo niente').toHaveLength(0);
  const t0 = Date.now();
  await ritira.click();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('ritirata');
  console.log(`[1400] ritiro: ${Date.now() - t0} ms`);
  await expect(ritira).toBeHidden();
  expect(ritiri()).toHaveLength(1);
  expect(ritiri()[0].data.id).toBe(invii()[0].data.id);
  expect(ritiri()[0].auth).toBe('Bearer anon-id-token');
  await bacheca.screenshot({ path: 'tests/.shots/ritiro-dopo.png' });
  await bacheca.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await bacheca.screenshot({ path: 'tests/.shots/ritiro-dopo-scuro.png' });
});

test('dal tasto destro si ritira allo stesso modo; una già risolta dice il perché e resta com\'era', async ({ openTab }) => {
  rispondi.feedbackRitira = () => ({ ok: false, reason: 'gia_risolto' });
  const bacheca = await openTab(BACHECA);
  await mandaDalRiquadro(bacheca, 'Già corretta nel frattempo');
  const riga = righe(bacheca).first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  await riga.locator('.bd-mia-titolo').click({ button: 'right' });
  await menuDi(bacheca).scegli('Ritira');
  const ritira = riga.locator('.bd-mia-ritira');
  await expect(ritira).toHaveText('Confermi?');
  await ritira.click();
  await expect(riga.locator('.bd-mia-esito')).toContainText('È già stata sistemata');
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda');
  await bacheca.screenshot({ path: 'tests/.shots/ritiro-gia-risolta.png' });
});

test('col server giù aspetta e non si perde; ritirata prima che parta, non parte più', async ({ app, openTab }) => {
  rispondi.feedbackSubmit = () => 'giu';
  const bacheca = await openTab(BACHECA);
  await mandaDalRiquadro(bacheca, 'Scritta mentre il server è giù');
  const riga = righe(bacheca).first();
  await expect.poll(() => invii().length, { timeout: 20_000 }).toBeGreaterThan(0);
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in partenza');
  expect(await app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(1);

  await riga.locator('.bd-mia-testa').click();
  await riga.locator('.bd-mia-ritira').click();
  await riga.locator('.bd-mia-ritira').click();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('ritirata');
  expect(await app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(0);
  rispondi.feedbackSubmit = (d) => ({ ok: true, stato: 'in_coda', id: d.id, num: 1 });
  const prima = invii().length;
  await app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.flush());
  expect(invii()).toHaveLength(prima);
});

test('arrivata con la risposta persa e ritirata col server irraggiungibile: Filo riprova da solo finché il server lo sa', async ({ app, openTab }) => {
  const sulServer = new Set();
  rispondi.feedbackSubmit = (d) => { sulServer.add(d.id); return 'giu'; };
  rispondi.feedbackRitira = () => 'giu';
  const bacheca = await openTab(BACHECA);
  await mandaDalRiquadro(bacheca, 'Arrivata, ma la risposta si è persa');
  const riga = righe(bacheca).first();
  await expect.poll(() => sulServer.size, { timeout: 20_000 }).toBe(1);
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in partenza');
  await riga.locator('.bd-mia-testa').click();
  await riga.locator('.bd-mia-ritira').click();
  await riga.locator('.bd-mia-ritira').click();
  await expect.poll(() => ritiri().length, { timeout: 20_000 }).toBeGreaterThan(0);
  const prima = invii().length;
  rispondi.feedbackRitira = (d) => { sulServer.delete(d.id); return { ok: true, stato: 'ritirata' }; };
  await expect.poll(() => sulServer.size, { timeout: 45_000, message: 'il server l’ha ancora, al lavoro' }).toBe(0);
  await expect(riga.locator('.bd-mia-stato')).toHaveText('ritirata');
  await expect.poll(() => app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(0);
  expect(invii(), 'riprova il ritiro, non l’invio').toHaveLength(prima);
});

test('al ritiro il server non riconosce più questa copia di Filo: la riga dice il motivo vero, non «non è partita»', async ({ app, openTab }) => {
  const bacheca = await openTab(BACHECA);
  await mandaDalRiquadro(bacheca, 'Arrivata, poi l’identità si perde');
  const riga = righe(bacheca).first();
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  await app.evaluate(() => {
    globalThis.SN_WALLET_MAIN.chiama = async () => { throw Object.assign(new Error('identità persa'), { code: 'identity_lost' }); };
  });
  await riga.locator('.bd-mia-testa').click();
  await riga.locator('.bd-mia-ritira').click();
  await riga.locator('.bd-mia-ritira').click();
  const esito = riga.locator('.bd-mia-esito');
  await expect(esito).toContainText('Non si può più ritirare da qui');
  await expect(esito).not.toContainText('non è partita');
  await expect(riga.locator('.bd-mia-stato')).toHaveText('in coda');
  await bacheca.screenshot({ path: 'tests/.shots/ritiro-identita-persa.png' });
});

test('«Ritira» non compare dove il server direbbe sempre di no: firmata dall’owner, o mandata da un altro computer', async ({ app, openTab }) => {
  await app.evaluate(async (_e, main) => {
    const req = process.getBuiltinModule('module').createRequire(main);
    const cfg = req('./auth/config');
    req('./auth/token-store').save({ refreshToken: 'rt-finto', email: cfg.adminEmails[0], name: 'Owner' });
    req('./auth/google-auth').restore();
    const M = globalThis.SN_SEGNALAZIONI_MIE;
    await M.registra({ id: 'dell-owner', feedbackId: 'dell-owner', testo: 'Mandata con la firma dell’owner', stato: 'inviata', num: '#10' });
    await M.importa([{ id: 'altrove', feedbackId: 'altrove', testo: 'Importata da un altro computer', stato: 'inviata', num: '#11', mittente: 'un-altro-segno' }]);
  }, resolve('src/main/main.js'));
  const bacheca = await openTab(BACHECA);
  await expect(righe(bacheca)).toHaveCount(2);
  for (const testo of ['Mandata con la firma', 'Importata da un altro']) {
    const riga = righe(bacheca).filter({ hasText: testo });
    await riga.locator('.bd-mia-testa').click();
    await expect(riga.locator('.bd-mia-testo')).toBeVisible();
    await expect(riga.locator('.bd-mia-ritira')).toBeHidden();
    await riga.locator('.bd-mia-titolo').click({ button: 'right' });
    await expect.poll(() => menuDi(bacheca).haVoce('Copia il testo'), { timeout: 10_000 }).toBe(true);
    expect(await menuDi(bacheca).haVoce('Ritira'), testo).toBe(false);
    await bacheca.keyboard.press('Escape');
    await expect(menuDi(bacheca).principale).toHaveCount(0);
  }
});

test('ritirata da Filo in chat: chiede l’OK col suo nome, la ferma sul server e la Bacheca dice «ritirata»', async ({ openTab }) => {
  const bacheca = await openTab(BACHECA);
  await mandaDalRiquadro(bacheca, 'Il tasto Salva non fa niente');
  await expect(righe(bacheca).first().locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });

  const home = await openTab('filo://newtab/');
  await home.evaluate(() => window.SN_SIDEBAR.open());
  await home.evaluate(() => { window.__filoSidebarTest.runFiloAction({ type: 'RITIRA_FEEDBACK', id: '#4321' }); });
  await expect(home.locator(CONFIRM_HOST)).toBeVisible();
  await home.screenshot({ path: 'tests/.shots/ritiro-dalla-chat.png' });
  expect(ritiri(), 'finché non dice OK non è successo niente').toHaveLength(0);
  const t0 = Date.now();
  await clickConfirm(home, 'ok');
  await expect.poll(() => ritiri().length, { timeout: 20_000 }).toBe(1);
  console.log(`[1742] ritiro dalla chat, dall'OK al server: ${Date.now() - t0} ms`);
  expect(ritiri()[0].data.id).toBe(invii()[0].data.id);
  await expect(righe(bacheca).first().locator('.bd-mia-stato')).toHaveText('ritirata');
});

test('una che il server non accetta non sparisce: il riquadro torna col testo e dice perché', async ({ app, openTab }) => {
  rispondi.feedbackSubmit = () => ({ ok: false, reason: 'campo_troppo_lungo', campo: 'text' });
  const bacheca = await openTab(BACHECA);
  await expect.poll(() => bacheca.evaluate(() => typeof window.SN_FEEDBACK_UI?.open)).toBe('function');
  await bacheca.evaluate(() => window.SN_FEEDBACK_UI.open());
  await bacheca.locator('.sn-fb-text').fill('Un testo che il server rifiuta');
  await bacheca.locator('.sn-fb-send').click();
  await expect(bacheca.locator('.sn-fb-status')).toContainText('il testo è troppo lungo', { timeout: 20_000 });
  await expect(bacheca.locator('.sn-fb-text')).toHaveValue('Un testo che il server rifiuta');
  await expect(righe(bacheca), 'non resta una riga che dice «in partenza»').toHaveCount(0);
  await bacheca.screenshot({ path: 'tests/.shots/invio-rifiutato.png' });
  expect(invii(), 'un no del server non si ritenta').toHaveLength(1);
  expect(await app.evaluate(() => globalThis.SN_FEEDBACK_OUTBOX.size())).toBe(0);
});
