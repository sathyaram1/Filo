// #2249 — l'owner chiede in chat di alzare il tetto elargibile (oggi il limite settimanale): il riquadro mostra il valore
// di adesso e quello nuovo, il sì lo scrive sul server, la pagina Gestione aperta si aggiorna, «annulla» lo rimette.
// Chi non è owner riceve un no senza riquadro. Il modello, le callable e Firestore sono finti; il resto è l'app vera.

import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE } from './helpers/gestione.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, fillConfirmInput, scrollConfirmToEnd, CONFIRM_HOST } from './helpers/confirm.mjs';

const OWNER_EMAIL = 'owner@prova.test';
const OWNER_REFRESH = 'rt-owner';
const SHOTS = join(process.cwd(), 'tests', '.shots', 'gestione-da-chat');

let server;
let base = '';
let documenti = {};
const patch = [];

const b64url = (s) => Buffer.from(s).toString('base64url');
const jwt = (uid, extra = {}) => `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify({ user_id: uid, sub: uid, ...extra }))}.firma`;
const aFs = (v) => (typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { doubleValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(aFs) } }
    : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aFs(x)])) } } : { stringValue: String(v) });
function daFs(v) {
  if ('integerValue' in v) return Number(v.integerValue);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, daFs(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(daFs);
  return Object.values(v)[0];
}

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createServer((req, res) => {
    let raw = '';
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(200, { idToken: jwt('anon-1'), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') {
        const rt = new URLSearchParams(raw).get('refresh_token');
        const suo = rt === OWNER_REFRESH;
        return json(200, { id_token: suo ? jwt('owner-1', { email: OWNER_EMAIL }) : jwt('anon-1'), refresh_token: rt, expires_in: '3600', user_id: suo ? 'owner-1' : 'anon-1' });
      }
      if (url.includes('/documents/')) {
        const doc = decodeURIComponent(url.split('/documents/')[1]);
        documenti[doc] = documenti[doc] || {};
        if (req.method === 'PATCH') {
          const valori = Object.fromEntries(Object.entries(JSON.parse(raw).fields || {}).map(([k, v]) => [k, daFs(v)]));
          // Il profilo dell'account l'app lo scrive da sé all'accesso: qui contano solo le impostazioni.
          if (doc.startsWith('config/')) patch.push({ doc, valori });
          Object.assign(documenti[doc], valori);
        }
        return json(200, { name: doc, fields: Object.fromEntries(Object.entries(documenti[doc]).map(([k, v]) => [k, aFs(v)])) });
      }
      const config = documenti['config/credits'];
      if (url === '/walletState') return json(200, { result: { posto: 'si', hasWallet: false, configured: true } });
      if (url === '/walletOverview') return json(200, { result: { config, limiteProposto: 11, budgetSettimanaUsd: 92, posti: { attivi: 1, totali: 2, massimi: config.postiMassimi, inAttesa: 2 }, giro: null, credito: null, freno: { acceso: false, fino: null }, guardrail: null, users: [], ownerInvites: [] } });
      if (url === '/walletApplicaManopole') return json(200, { result: { ok: true, at: new Date().toISOString(), somma: {}, errori: [] } });
      return json(404, { error: { message: `not found ${url}` } });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, { FILO_FUNCTIONS_BASE: base, FILO_IDENTITY_ENDPOINT: `${base}/accounts:signUp`, FILO_SECURE_TOKEN_ENDPOINT: `${base}/token`, FILO_ADMIN_EMAILS: OWNER_EMAIL });
});
test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS']) delete process.env[k];
  await new Promise((r) => server.close(r));
});
test.beforeEach(() => {
  patch.length = 0;
  documenti = {
    'config/credits': {
      limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, giorniPostoAttivo: 14, postiNuoviPerRete: 3, sogliaFrenoComunePct: 10,
      invitesMaxUses: 3, moltiplicatore: 3, margineFinitoUsd: 5, chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: true,
    },
    'config/automation': { enabled: false, routinesEnabled: true },
  };
});

// L'accesso dell'owner, e Firestore (col suo indirizzo scritto nel codice) portato sul server finto.
async function entraOwner(app) {
  const admin = await app.evaluate(async (_e, o) => {
    const path = process.getBuiltinModule('path');
    const req = process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/config').secureTokenEndpoint = `${o.base}/token`;
    req('./auth/token-store').save({ refreshToken: o.refresh, email: o.email, name: 'Owner di prova', picture: '' });
    const ga = req('./auth/google-auth');
    ga.restore();
    await ga.getIdToken();
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/firestore\.googleapis\.com/, o.base), init);
    return ga.isAdmin();
  }, { base, refresh: OWNER_REFRESH, email: OWNER_EMAIL });
  expect(admin).toBe(true);
}
const imposta = (chiave, valore, id = 'g1') => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave, valore }) }] });
const ultimaRichiesta = async (app) => JSON.stringify((await chiamateAlModello(app)).at(-1));

test('«alza il tetto elargibile a 15»: il riquadro dice adesso e dopo, il sì lo scrive e Gestione aperta lo mostra, annulla lo rimette', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app);
  const gestione = await openTab(`${GESTIONE}#utenti`);
  await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 15_000 });
  await shell.locator('.tab').first().click();
  await modelloFinto(app, [imposta('tetto elargibile', '15 dollari', 'g1'), { text: 'Va bene, resta com\'è.' }]);

  const t0 = Date.now();
  await chiedi(page, 'alza il tetto elargibile a 15 dollari');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Limite settimanale → 15 $');
  console.log(`[misura] dalla richiesta al riquadro, senza il tempo del modello: ${Date.now() - t0} ms`);
  const testo = await confirmText(page);
  expect(testo).toContain('Adesso: 11 $');
  expect(testo).toContain('Il tetto elargibile dei crediti non c\'è più');
  expect((await confirmState(page)).hasInput, 'un clic basta').toBe(false);
  await page.screenshot({ path: join(SHOTS, 'riquadro-chiaro.png') });

  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(patch, 'un no non scrive niente').toEqual([]);

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [imposta('limiteSettimanaleUsd', 15, 'g2'), { text: 'Ho portato il limite settimanale a 15 $.' }]);
  await chiedi(page, 'anzi sì, mettilo a 15');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  await scrollConfirmToEnd(page);
  const t1 = Date.now();
  await clickConfirm(page, 'ok');
  await expect.poll(() => patch.length, { timeout: 10_000 }).toBe(1);
  expect(patch[0]).toEqual({ doc: 'config/credits', valori: { limiteSettimanaleUsd: 15 } });
  await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('15', { timeout: 10_000 });
  console.log(`[misura] dal sì alla pagina Gestione aggiornata: ${Date.now() - t1} ms`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho portato il limite' })).toBeVisible({ timeout: 10_000 });
  expect(await ultimaRichiesta(app)).toMatch(/Limite settimanale, da 11 \$ a 15 \$/);
  await page.screenshot({ path: join(SHOTS, 'fatto-chiaro.png') });

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [{ toolCalls: [{ id: 'u1', name: 'filo', arguments: '{"azione":"annulla"}' }] }, { text: 'Rimesso a 11 $.' }]);
  await chiedi(page, 'annulla');
  await page.locator('.dash-action-btn', { hasText: 'Rimettere com\'era' }).click({ timeout: 15_000 });
  expect(await confirmText(page)).toMatch(/Gestione, Limite settimanale:[\s\S]*11 \$[\s\S]*15 \$/);
  await page.screenshot({ path: join(SHOTS, 'annulla-chiaro.png') });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 10_000 });
  expect(patch[1].valori).toEqual({ limiteSettimanaleUsd: 11 });
});

test('accendere l\'approvazione automatica vuole la parola «conferma»; leggere dà al modello i valori veri', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await entraOwner(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'l1', name: 'impostazioni', arguments: '{"azione":"gestione_leggi","cerca":"posti massimi"}' }] },
    { text: 'I posti massimi sono 25.' },
    imposta('Modalità automatica', 'accesa'),
    { text: 'Accesa.' },
  ]);
  await chiedi(page, 'quanti posti massimi ci sono?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'sono 25' })).toBeVisible({ timeout: 15_000 });
  expect(await ultimaRichiesta(app)).toMatch(/\[postiMassimi\] Posti massimi: 25/);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);

  await chiedi(page, 'accendi la modalità automatica');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Modalità automatica → acceso');
  expect((await confirmState(page)).hasInput).toBe(true);
  await page.screenshot({ path: join(SHOTS, 'riquadro-conferma-scuro.png') });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => patch.filter((p) => p.doc === 'config/automation').at(-1)?.valori.enabled, { timeout: 10_000 }).toBe(true);
});

test('ogni scheda di Gestione aperta rilegge le sue impostazioni quando cambiano dalla chat, e non toglie quello che si sta scrivendo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  await entraOwner(app);
  const gestione = await openTab(`${GESTIONE}#automation`);
  await expect(gestione.locator('#mgFixInstructions')).toBeVisible({ timeout: 15_000 });
  const annuncia = (scheda) => app.evaluate((_e, s) => {
    const path = process.getBuiltinModule('path');
    process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./services/broadcast')
      .broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.GESTIONE_CAMBIATA, scheda: s });
  }, scheda);
  await gestione.evaluate(() => {
    const vero = window.filo.message;
    window.__lette = [];
    window.filo.message = (m) => { window.__lette.push(m.type); return vero.call(window.filo, m); };
  });
  const lette = () => gestione.evaluate(() => window.__lette);
  const azzera = () => gestione.evaluate(() => { window.__lette = []; });
  for (const [scheda, attese] of [
    ['stats', ['redteam_open_get', 'in_pausa_get']],
    ['crediti', ['routine_crediti_get']],
    ['automation', ['automation_get', 'automation_caps_get', 'automation_sessions_get', 'manutentore_recap_get']],
  ]) {
    await azzera();
    await annuncia(scheda);
    for (const t of attese) await expect.poll(lette, { message: `${scheda}: ${t}`, timeout: 8_000 }).toContain(t);
  }

  await gestione.locator('#mgFixInstructions').click();
  await gestione.keyboard.type('sto scrivendo');
  await azzera();
  await annuncia('automation');
  // La fila non ha campi in scrittura e si rilegge subito: quando ha risposto, l'annuncio è arrivato a tutta la pagina.
  await expect.poll(lette, { timeout: 8_000 }).toContain('manutentore_recap_get');
  expect(await lette()).not.toContain('automation_caps_get');
  await expect(gestione.locator('#mgFixInstructions')).toHaveValue('sto scrivendo');
});

test('chi non gestisce Filo: nessun riquadro, nessuna scrittura, e il modello sa perché', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [imposta('postiMassimi', 99), { text: 'Non posso: lo cambia solo chi gestisce Filo.' }]);
  await chiedi(page, 'porta i posti massimi a 99');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'solo chi gestisce Filo' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(await ultimaRichiesta(app)).toMatch(/NON (cambiata|eseguita)[^"]*solo chi gestisce Filo/);
  expect(patch).toEqual([]);
});
