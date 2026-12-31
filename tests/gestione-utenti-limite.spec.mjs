// Gestione → Utenti col limite settimanale (#3148 § 8): l'owner finto scrive una manopola in config/credits e la
// rilegge, un valore fuori regola si rifiuta col motivo, accanto al limite c'è il valore della formula, i posti
// mostrano la settimana in percentuale (trattino se ignota) e il limite personale si mette e si toglie.
// Server delle callable, identità e Firestore sono un HTTP locale, come in wallet-owner-page.spec.mjs.

import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const OWNER_EMAIL = 'owner@prova.test';
const OWNER_REFRESH = 'rt-owner';
const P1 = 'abcdef0123456789';
const P2 = '0123456789abcdef';

let server;
let base = '';
let configDoc = {};
const patch = [];
let applicate = 0;
const limitiChiesti = [];
let limitePersonale = null;
let rispostaLimite = null; // la risposta di walletLimitePersonale coi limiti di tutti oltre il tetto (#3460.1)
let limiti = null; // il tetto della somma dei limiti (#3460); fattore < 1 = abbassati

function b64url(s) { return Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function jwt(uid, extra = {}) {
  return `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify({ user_id: uid, sub: uid, ...extra }))}.firma`;
}
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}
function aFs(v) {
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aFs) } };
  if (v && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aFs(x)])) } };
  return { stringValue: String(v) };
}
function daFs(v) {
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(daFs);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, daFs(x)]));
  return v.stringValue;
}

function configDiPartenza() {
  return {
    limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, giorniPostoAttivo: 14, giorniPostoMaiUsato: 1, postiNuoviPerRete: 3,
    sogliaFrenoComunePct: 10, invitesMaxUses: 3, moltiplicatore: 3, margineFinitoUsd: 5,
    chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }, { rinnovoGiorno: 20, importoUsd: 200 }], ripiegoPagamento: true,
  };
}
const budget = (c) => Math.round(c.chiaviAnthropic.reduce((a, k) => a + k.importoUsd, 0) * 12 / 52 * 100) / 100;
const proposto = (c) => Math.round(budget(c) * c.moltiplicatore / c.postiMassimi * 100) / 100;

function righe() {
  const f = limiti ? limiti.fattore : 1;
  const lim = Math.floor((limitePersonale == null ? configDoc.limiteSettimanaleUsd : limitePersonale) * f * 100) / 100;
  return [
    { pseudonym: P1, createdAt: '2026-12-01T08:00:00.000Z', entrata: 'libero', limiteUsd: lim, limitePersonaleUsd: limitePersonale,
      usoSettimanaUsd: lim * 0.4, ultimoUsoAt: '2026-12-14T10:00:00.000Z', attivo: true, chiaveDaRitirare: false, disabled: false },
    { pseudonym: P2, createdAt: '2026-11-20T08:00:00.000Z', entrata: 'attesa', limiteUsd: configDoc.limiteSettimanaleUsd, limitePersonaleUsd: null,
      usoSettimanaUsd: null, ultimoUsoAt: null, attivo: false, chiaveDaRitirare: false, disabled: false },
  ];
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = {}; }
      if (url === '/accounts:signUp') return json(res, 200, { idToken: jwt('anon-1'), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') {
        const rt = new URLSearchParams(raw).get('refresh_token');
        if (rt === OWNER_REFRESH) return json(res, 200, { id_token: jwt('owner-1', { email: OWNER_EMAIL }), refresh_token: rt, expires_in: '3600', user_id: 'owner-1' });
        return json(res, 200, { id_token: jwt('anon-1'), refresh_token: rt, expires_in: '3600', user_id: 'anon-1' });
      }
      if (url.includes('/databases/(default)/documents/')) {
        const doc = url.split('/databases/(default)/documents/')[1];
        if (doc === 'config/credits') {
          if (req.method === 'PATCH') {
            const mask = [...new URL(req.url, 'http://x').searchParams.getAll('updateMask.fieldPaths')];
            const valori = Object.fromEntries(Object.entries(body.fields || {}).map(([k, v]) => [k, daFs(v)]));
            patch.push({ mask, valori });
            Object.assign(configDoc, valori);
          }
          return json(res, 200, { name: doc, fields: Object.fromEntries(Object.entries(configDoc).map(([k, v]) => [k, aFs(v)])) });
        }
        return json(res, 200, { name: doc, fields: {} });
      }
      if (url === '/walletState') return json(res, 200, { result: { posto: 'si', hasWallet: false, configured: true } });
      if (url === '/walletOverview') {
        return json(res, 200, { result: {
          config: configDoc, limiteProposto: proposto(configDoc), budgetSettimanaUsd: budget(configDoc),
          posti: { attivi: 1, totali: 2, massimi: configDoc.postiMassimi, inAttesa: 4 }, limiti,
          giro: { at: '2026-12-15T09:00:00.000Z', errori: ['limite 0123456789abcdef: openrouter 503'] },
          credito: { totaleUsd: 400, rimastoUsd: 230, prossimoRinnovo: '2026-12-20T00:00:00.000Z', chiavi: [
            { importoUsd: 200, rinnovo: '2026-12-13', prossimo: '2027-01-13', spesoUsd: 20, rimastoUsd: 180 },
            { importoUsd: 200, rinnovo: '2026-11-20', prossimo: '2026-12-20', spesoUsd: 150, rimastoUsd: 50 },
          ] },
          freno: { acceso: false, fino: null }, guardrail: null, users: righe(),
          ownerInvites: [{ code: 'AAAA2222', max: 3, used: 1, uses: [{ pseudonym: P1, at: '2026-12-01T08:00:00.000Z' }], createdAt: '2026-11-30T09:00:00.000Z' }],
        } });
      }
      if (url === '/walletApplicaManopole') {
        applicate += 1;
        return json(res, 200, { result: { ok: true, at: new Date().toISOString(), somma: { allineate: 2 }, errori: [] } });
      }
      if (url === '/walletLimitePersonale') {
        limitiChiesti.push(body.data);
        limitePersonale = body.data.usd;
        const lim = limitePersonale == null ? configDoc.limiteSettimanaleUsd : limitePersonale;
        if (rispostaLimite) return json(res, 200, { result: rispostaLimite });
        return json(res, 200, { result: { ok: true, limiteUsd: lim, applicato: true } });
      }
      if (url === '/walletUserDetail') {
        const lei = righe().find((u) => body.data && u.pseudonym === body.data.pseudonym);
        return json(res, 200, { result: lei ? { found: true, ...lei } : { found: false } });
      }
      json(res, 404, { error: { message: 'not found ' + url } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
  process.env.FILO_ADMIN_EMAILS = OWNER_EMAIL;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => {
  configDoc = configDiPartenza();
  patch.length = 0;
  applicate = 0;
  limitiChiesti.length = 0;
  limitePersonale = null;
  rispostaLimite = null;
  limiti = null;
});

async function simulaOwner(app) {
  return app.evaluate(async ({}, o) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const cfg = req('./auth/config');
    const store = req('./auth/token-store');
    const ga = req('./auth/google-auth');
    cfg.secureTokenEndpoint = o.tokenEndpoint;
    store.save({ refreshToken: o.refresh, email: o.email, name: 'Owner di prova', picture: '' });
    ga.restore();
    await ga.getIdToken();
    return ga.isAdmin();
  }, { tokenEndpoint: process.env.FILO_SECURE_TOKEN_ENDPOINT, refresh: OWNER_REFRESH, email: OWNER_EMAIL });
}

// Firestore ha l'indirizzo scritto nel codice: nel main il `fetch` globale lo ridirige al finto.
async function dirottaFirestore(app, b) {
  await app.evaluate((_, indirizzo) => {
    if (globalThis.__filoFetchVero) return;
    const vero = globalThis.fetch;
    globalThis.__filoFetchVero = vero;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/firestore\.googleapis\.com/, indirizzo), init);
  }, b);
}

async function apriOwner(app) {
  expect(await simulaOwner(app)).toBe(true);
  await dirottaFirestore(app, base);
  const shell = await primaFinestra(app);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${GESTIONE}#utenti`);
  const deadline = Date.now() + 15_000;
  let page = null;
  while (Date.now() < deadline && !page) {
    page = app.windows().find((w) => { try { return w.url().startsWith(GESTIONE); } catch (_) { return false; } }) || null;
    if (!page) await new Promise((r) => setTimeout(r, 100));
  }
  if (!page) throw new Error('apriOwner: nessuna finestra per ' + GESTIONE);
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await expect(page.locator('#ownerSection')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 15_000 });
  return page;
}

test('l’owner scrive il limite settimanale, va alle chiavi e dopo una ricarica si rilegge 15; accanto c’è il valore della formula', async ({ app }) => {
  const page = await apriOwner(app);
  // La formula accanto al limite: budget della settimana × moltiplicatore ÷ posti massimi, dal server.
  const formula = page.locator('#knob-limite-formula');
  await expect(formula).toHaveText(`la formula dà ${String(proposto(configDiPartenza())).replace('.', ',')} $`);

  const t0 = Date.now();
  await page.fill('#knob-limiteSettimanaleUsd', '15');
  await page.click('#knob-limiteSettimanaleUsd-salva');
  await expect(page.locator('#knob-limiteSettimanaleUsd-msg')).toHaveText('Salvato e arrivato alle chiavi.', { timeout: 15_000 });
  console.log(`[misura] manopola salvata e applicata in ${Date.now() - t0} ms`);
  expect(patch).toEqual([{ mask: ['limiteSettimanaleUsd'], valori: { limiteSettimanaleUsd: 15 } }]);
  expect(applicate).toBe(1);

  // Cambiare i posti massimi cambia la formula: la pagina la rilegge dopo il salvataggio.
  await page.fill('#knob-postiMassimi', '50');
  await page.click('#knob-postiMassimi-salva');
  await expect(page.locator('#knob-postiMassimi-msg')).toHaveText('Salvato e arrivato alle chiavi.', { timeout: 15_000 });
  await expect(formula).toHaveText(`la formula dà ${String(proposto(configDoc)).replace('.', ',')} $`);
  // Un clic sulla formula mette il suo valore nel campo del limite.
  await formula.click();
  await expect(page.locator('#knob-limiteSettimanaleUsd')).toHaveValue(String(proposto(configDoc)));
  await page.fill('#knob-limiteSettimanaleUsd', '15');

  await ricaricaSu(page, 'utenti');
  await expect(page.locator('#knob-limiteSettimanaleUsd')).toHaveValue('15', { timeout: 15_000 });
  await expect(page.locator('#knob-postiMassimi')).toHaveValue('50');

  // Il tasto destro sulla manopola la spiega.
  await page.locator('.sn-manopola[data-chiave="limiteSettimanaleUsd"] label').click({ button: 'right' });
  await expect(menuDi(page).locator('text=/Si azzera il lunedì/').first()).toBeVisible({ timeout: 5000 });
});

test('un valore fuori regola si rifiuta col motivo e non arriva al server, né dalla pagina né dal main', async ({ app }) => {
  const page = await apriOwner(app);
  await page.fill('#knob-limiteSettimanaleUsd', '20000');
  await page.click('#knob-limiteSettimanaleUsd-salva');
  await expect(page.locator('#knob-limiteSettimanaleUsd-msg')).toHaveText('Limite settimanale: al massimo 10.000.');
  await page.fill('#knob-postiMassimi', '2.5');
  await page.click('#knob-postiMassimi-salva');
  await expect(page.locator('#knob-postiMassimi-msg')).toHaveText('Posti massimi: un numero intero, senza virgola.');
  // Il main rifà il controllo: una richiesta che salta la pagina non scrive.
  const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.WALLET_OWNER_KNOBS_SET, patch: { chiaviAnthropic: [{ rinnovoGiorno: 40, importoUsd: 200 }] } }));
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/Chiave 1, giorno di rinnovo: fra 1 e 31/);
  expect(patch).toEqual([]);
  expect(applicate).toBe(0);
});

test('limiti abbassati perché insieme superano il tetto: il numero dei posti lo dice, e la scheda dice da quanto (#3460)', async ({ app }) => {
  limiti = { sommaUsd: 550, tettoUsd: 275, fattore: 0.5 };
  limitePersonale = 30;
  const page = await apriOwner(app);
  const riquadro = page.locator('#ownerNumeri .sn-wallet-numero', { hasText: 'con un posto' });
  await expect(riquadro.locator('.sn-wallet-numero-nota')).toHaveText('limiti abbassati al 50%');
  await expect(riquadro).toHaveAttribute('title', /sommano 550 \$ e il tetto è 275 \$/);
  await riquadro.click({ button: 'right' });
  await expect(menuDi(page).locator('text=/abbassa tutti in proporzione/').first()).toBeVisible({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await page.locator(`#ownerUsers tr.sn-wallet-user[data-pseudonym="${P1}"]`).click();
  const scheda = page.locator(`#ownerUsers tr.sn-wallet-user-detail[data-pseudonym="${P1}"]`);
  await expect(scheda).toContainText('15 $, personale (abbassato da 30 $)');
  mkdirSync(join(process.cwd(), 'tests', '.shots'), { recursive: true });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await page.waitForTimeout(600);
    await page.locator('#ownerSection').screenshot({ path: join(process.cwd(), 'tests', '.shots', `3460-gestione-${tema}.png`) });
  }

  // Sotto il tetto non c'è niente da dire.
  limiti = { sommaUsd: 41, tettoUsd: 275, fattore: 1 };
  await ricaricaSu(page, 'utenti');
  await expect(riquadro).toBeVisible({ timeout: 15_000 });
  await expect(riquadro.locator('.sn-wallet-numero-nota')).toHaveCount(0);
});

test('i posti mostrano la settimana in percentuale (trattino se ignota) e il limite personale si mette e si toglie', async ({ app }) => {
  const page = await apriOwner(app);
  const riga1 = page.locator(`#ownerUsers tr.sn-wallet-user[data-pseudonym="${P1}"]`);
  const riga2 = page.locator(`#ownerUsers tr.sn-wallet-user[data-pseudonym="${P2}"]`);
  await expect(riga1.locator('td').nth(1)).toHaveText('40%');
  await expect(riga2.locator('td').nth(1)).toHaveText('—');
  await expect(riga1.locator('td').nth(2)).toHaveText('11 $');
  await expect(riga1.locator('td').nth(4)).toHaveText('da sola');
  await expect(riga2.locator('td').nth(4)).toHaveText('dalla lista');
  // Stato: posti, lista, credito Anthropic per chiave, errori del giro.
  await expect(page.locator('#ownerNumeri')).toContainText('posto attivo su 25');
  await expect(page.locator('#ownerNumeri')).toContainText('in lista d’attesa');
  await expect(page.locator('#ownerCredito')).toContainText('chiave 2, rimasti su 200 $');
  await expect(page.locator('#ownerGiroErrori')).toContainText('openrouter 503');
  await expect(page.locator('#ownerSection')).not.toContainText(/\bcrediti\b|saldo|regal/i);

  await riga1.click();
  const scheda = page.locator(`#ownerUsers tr.sn-wallet-user-detail[data-pseudonym="${P1}"]`);
  const campo = scheda.locator('.sn-wallet-limite-input');
  await expect(campo).toBeVisible();
  await campo.fill('30');
  await scheda.locator('.sn-wallet-limite-salva').click();
  await expect(scheda.locator('.sn-wallet-limite-msg')).toHaveText('Limite personale 30 $: arrivato alla sua chiave.', { timeout: 15_000 });
  await expect(riga1.locator('td').nth(2)).toHaveText('30 $ personale');

  mkdirSync(join(process.cwd(), 'tests', '.shots'), { recursive: true });
  await page.locator('#ownerSection').screenshot({ path: join(process.cwd(), 'tests', '.shots', '3148-gestione-utenti.png') });

  // Quello che si mette si toglie: dal tasto destro della riga, che rimanda null.
  await riga1.click({ button: 'right' });
  await menuDi(page).scegli('Torna al limite di tutti');
  await expect(scheda.locator('.sn-wallet-limite-msg')).toHaveText('Torna al limite di tutti, 11 $: arrivato alla sua chiave.', { timeout: 15_000 });
  await expect(riga1.locator('td').nth(2)).toHaveText('11 $');
  expect(limitiChiesti).toEqual([{ pseudonym: P1, usd: 30 }, { pseudonym: P1, usd: null }]);

  // Coi posti tutti presi il limite che resta è più basso di quello scritto: lo dice la conferma, col numero degli altri.
  rispostaLimite = { ok: true, limiteUsd: 76.07, applicato: true, tettoUsd: 276.93, comune: { prima: 11, dopo: 8.36 } };
  await campo.fill('100');
  await scheda.locator('.sn-wallet-limite-salva').click();
  await expect(scheda.locator('.sn-wallet-limite-msg')).toHaveText('Limite personale 76,07 $: arrivato alla sua chiave. I limiti insieme superano il tetto di 276,93 $: vale questo invece di 100 $. Quello di tutti scende da 11 $ a 8,36 $.', { timeout: 15_000 });
  await scheda.screenshot({ path: join(process.cwd(), 'tests', '.shots', '3460-1-conferma-limite.png') });
});
