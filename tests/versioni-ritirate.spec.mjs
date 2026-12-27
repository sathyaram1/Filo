// #2120 — l'owner ritira e rimette una versione da Gestione, e chi la sta usando lo legge nella home e in un avviso.
// Firestore e identità sono un HTTP locale; cosa fa l'aggiornamento lo tiene tests/unit/versioniRitirate.test.mjs.

import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { home as homeDi, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from './helpers/confirm.mjs';

const SHOTS = 'tests/.shots';
const OWNER_EMAIL = 'owner@prova.test';
const PROGETTO = 'projects/filo-prova/databases/(default)/documents';

let server;
const stato = { ritirate: null, pubblicate: [], scritture: [], leggibile: true, scrivibile: true };

const b64url = (s) => Buffer.from(s).toString('base64url');
const jwt = (dati) => `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify(dati))}.firma`;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const json = (s, b) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
      const url = decodeURIComponent(req.url.split('?')[0]);
      if (url === '/accounts:signUp') return json(200, { idToken: jwt({ sub: 'anon-1' }), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') {
        const owner = new URLSearchParams(raw).get('refresh_token') === 'rt-owner';
        const id = owner ? 'owner-1' : 'utente-1';
        return json(200, { id_token: jwt({ sub: id, user_id: id, email: owner ? OWNER_EMAIL : 'utente@prova.test' }), refresh_token: owner ? 'rt-owner' : 'rt-utente', expires_in: '3600', user_id: id });
      }
      if (url.endsWith('/config/versioniRitirate')) {
        if (!stato.leggibile) return json(503, {});
        if (!stato.ritirate) return json(404, { error: { status: 'NOT_FOUND' } });
        return json(200, { fields: { versioni: { arrayValue: { values: stato.ritirate.map((stringValue) => ({ stringValue })) } } } });
      }
      if (url.endsWith('/ancoreRilascio')) return json(200, { documents: stato.pubblicate.map((v) => ({ name: `${PROGETTO}/ancoreRilascio/v${v}` })) });
      if (url.endsWith(':commit')) {
        const w = JSON.parse(raw).writes[0];
        if (!String(w.update.name).endsWith('/config/versioniRitirate')) return json(200, { writeResults: [{}] });
        if (!stato.scrivibile) return json(503, {});
        stato.scritture.push({ nome: w.update.name, auth: req.headers.authorization || '', mask: w.updateMask, trasforma: w.updateTransforms });
        const t = w.updateTransforms.find((x) => x.fieldPath === 'versioni');
        const [v] = (t.appendMissingElements || t.removeAllFromArray).values.map((x) => x.stringValue);
        const altre = (stato.ritirate || []).filter((x) => x !== v);
        stato.ritirate = t.appendMissingElements ? [...altre, v] : altre;
        return json(200, { writeResults: [{}] });
      }
      return json(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FIRESTORE_BASE = `${base}/v1/${PROGETTO}`;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
  process.env.FILO_ADMIN_EMAILS = OWNER_EMAIL;
  mkdirSync(SHOTS, { recursive: true });
});

test.afterAll(async () => {
  for (const k of ['FILO_FIRESTORE_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => {
  Object.assign(stato, { ritirate: null, pubblicate: ['0.3.9', '0.3.10', '0.3.11', '0.3.12'], scritture: [], leggibile: true, scrivibile: true });
});

const entra = (app, chi) => app.evaluate(async (_e, o) => {
  const Module = process.getBuiltinModule('module');
  const path = process.getBuiltinModule('path');
  const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  req('./auth/config').secureTokenEndpoint = o.token;
  req('./auth/token-store').save({ refreshToken: o.chi === 'owner' ? 'rt-owner' : 'rt-utente', email: o.chi === 'owner' ? o.owner : 'utente@prova.test', name: 'Prova', picture: '' });
  const ga = req('./auth/google-auth');
  ga.restore();
  await ga.getIdToken();
  return ga.isAdmin();
}, { chi, token: process.env.FILO_SECURE_TOKEN_ENDPOINT, owner: OWNER_EMAIL });

const scuro = (p) => p.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));

test('l\'owner ritira una versione, la rimette, e ogni no dice perché', async ({ app, openTab }) => {
  expect(await entra(app, 'owner')).toBe(true);
  const mg = await openTab('filo://manage/manage.html');
  await apriScheda(mg, 'stats');
  // Prima di ogni attesa sul blocco: su main è la foto di com'era la scheda.
  await mg.locator('#panel-stats').screenshot({ path: `${SHOTS}/2120-gestione-apertura.png` });
  const blocco = mg.locator('#mgVrBlocco');
  const campo = mg.locator('#mgVrNumero');
  const msg = mg.locator('#mgVrMsg');
  const ritira = mg.locator('#mgVrRitira');
  const riga = (v) => mg.locator(`.mg-vr-riga[data-versione="${v}"]`);
  await expect(msg).toHaveText('Nessuna versione ritirata.');
  expect(await mg.locator('#mgVrPubblicate option').evaluateAll((o) => o.map((x) => x.value))).toEqual(['0.3.12', '0.3.11', '0.3.10', '0.3.9']);

  // Vuoto e soli spazi non fanno niente; quello che non è una versione, o che non è uscita, si dice.
  await ritira.click();
  await campo.fill('   ');
  await campo.press('Enter');
  await expect(msg).toHaveText('Nessuna versione ritirata.');
  for (const [testo, frase] of [['<b>0.3.12</b>', /numero intero/], ['0.3', /numero intero/], ['0.3.99', /0\.3\.99 non risulta pubblicata/]]) {
    await campo.fill(testo);
    await campo.press('Enter');
    await expect(msg).toHaveText(frase);
    await expect(campo).toHaveValue(testo);
  }
  expect(stato.scritture).toEqual([]);

  // Il tempo detto all'owner è l'intervallo di serie dei controlli, non un numero scritto qui.
  await expect.poll(() => mg.evaluate(() => {
    window.SN_CONST = { ...window.SN_CONST, oreControlloAggiornamenti: () => 6 };
    return window.SN_CONST.oreControlloAggiornamenti();
  })).toBe(6);
  await campo.fill('v0.3.11');
  await campo.press('Enter');
  await expect(riga('0.3.11')).toBeVisible();
  await expect(msg).toHaveText(/La 0\.3\.11 è ritirata.*entro 6 ore/);
  await expect(msg).not.toContainText('filo.red');
  await expect(campo).toHaveValue('');
  expect(stato.scritture).toEqual([{
    nome: `${PROGETTO}/config/versioniRitirate`,
    auth: expect.stringMatching(/^Bearer /),
    mask: { fieldPaths: [] },
    trasforma: [
      { fieldPath: 'versioni', appendMissingElements: { values: [{ stringValue: '0.3.11' }] } },
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
    ],
  }]);

  // L'ultima pubblicata si scarica ancora da filo.red: va detto.
  await campo.fill('0.3.12');
  await ritira.click();
  await expect(msg).toContainText('finché non la togli anche da GitHub');
  expect(await mg.locator('.mg-vr-riga').evaluateAll((r) => r.map((x) => x.dataset.versione))).toEqual(['0.3.12', '0.3.11']);
  await blocco.scrollIntoViewIfNeeded();
  await mg.locator('#panel-stats').screenshot({ path: `${SHOTS}/2120-gestione.png` });

  // Rimessa: la riga resta dov'era, così il secondo clic non prende quella sotto.
  await riga('0.3.12').getByRole('button').click();
  await expect(riga('0.3.12')).toHaveClass(/is-buona/);
  await expect(riga('0.3.12').getByRole('button')).toHaveText('Ritira');
  expect(stato.ritirate).toEqual(['0.3.11']);
  await scuro(mg);
  await expect(mg.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
  await mg.locator('#panel-stats').screenshot({ path: `${SHOTS}/2120-gestione-scuro.png` });

  // Il tasto destro fa lo stesso gesto della riga.
  await riga('0.3.11').click({ button: 'right' });
  const menu = menuDi(mg);
  await expect(menu.voce('Copia il numero')).toHaveCount(1);
  await mg.screenshot({ path: `${SHOTS}/2120-gestione-destro.png` });
  await menu.scegli('Rimetti');
  await expect(riga('0.3.11')).toHaveClass(/is-buona/);
  expect(stato.ritirate).toEqual([]);

  // Un salvataggio che non arriva non si finge fatto.
  stato.scrivibile = false;
  await campo.fill('0.3.10');
  await ritira.click();
  await expect(msg).toHaveText(/non l’ha salvato/);
  await expect(riga('0.3.10')).toHaveCount(0);
  await expect(campo).toHaveValue('0.3.10');
});

test('«ritira la 0.3.12» detto in chat: il riquadro lo dice, il sì lo scrive e Gestione aperta lo mostra', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  stato.ritirate = ['0.3.9'];
  const chat = await homeDi(app);
  expect(await entra(app, 'owner')).toBe(true);
  const mg = await openTab('filo://manage/manage.html');
  await apriScheda(mg, 'stats');
  await expect(mg.locator('#mgVrMsg')).toHaveText('Nessuna versione ritirata.');
  await shell.locator('.tab').first().click();
  await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave: 'versioni ritirate', valore: 'ritira 0.3.12' }) }] },
    { text: 'Fatto: ritirata.' },
  ]);
  await chiedi(chat, 'ritira la 0.3.12');
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('Entra: 0.3.12.');
  await chat.screenshot({ path: `${SHOTS}/2120-chat-conferma.png` });
  expect(stato.scritture).toEqual([]);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Fatto: ritirata.' })).toBeVisible({ timeout: 15_000 });
  expect(stato.ritirate).toEqual(['0.3.12']);
  await expect(mg.locator('.mg-vr-riga[data-versione="0.3.12"]')).toBeVisible({ timeout: 10_000 });
});

test('l\'elenco che non si legge non si scrive: lo dice e si riprova da lì', async ({ app, openTab }) => {
  await entra(app, 'owner');
  stato.leggibile = false;
  stato.ritirate = ['0.3.12'];
  const mg = await openTab('filo://manage/manage.html');
  await apriScheda(mg, 'stats');
  await expect(mg.locator('#mgVrMsg')).toHaveText(/non riesco a leggere/);
  await expect(mg.locator('#mgVrRitira')).toBeHidden();
  await mg.locator('#mgVrBlocco').screenshot({ path: `${SHOTS}/2120-gestione-illeggibile.png` });
  stato.leggibile = true;
  await mg.locator('#mgVrRiprova').click();
  await expect(mg.locator('.mg-vr-riga[data-versione="0.3.12"]')).toBeVisible();
  await expect(mg.locator('#mgVrRiprova')).toBeHidden();
});

test('chi non è owner non vede l\'elenco e non lo cambia', async ({ app, openTab }) => {
  expect(await entra(app, 'utente')).toBe(false);
  const mg = await openTab('filo://manage/manage.html');
  await expect(mg.locator('#mgVrBlocco')).toBeHidden();
  for (const m of [{ type: 'versioni_ritirate_get' }, { type: 'versioni_ritirate_set', versione: '0.3.12', ritirata: true }]) {
    expect(await mg.evaluate((x) => chrome.runtime.sendMessage(x), m)).toMatchObject({ ok: false, code: 'not_admin' });
  }
  expect(stato.scritture).toEqual([]);
});

test('chi ha una versione ritirata lo legge nella home e in un avviso, senza un pulsante che non serve', async ({ app, avvisi }) => {
  let home = null;
  await expect.poll(() => Boolean(home = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }))).toBe(true);
  await home.waitForLoadState('domcontentloaded');
  await expect(home.locator('#tieni')).toBeVisible({ timeout: 10_000 });
  await home.screenshot({ path: `${SHOTS}/2120-home-senza-ritiri.png` });
  await app.evaluate(async () => {
    globalThis.__filoUpdater.perProva({ versione: '0.3.12', ritirate: ['0.3.12'] });
    await globalThis.__filoUpdater.aggiornaRitirate();
  });
  const carta = home.locator('#accade .dash-carta[data-tipo="avviso"]', { hasText: '0.3.12' });
  await expect(carta).toContainText('è stata ritirata perché ha un problema', { timeout: 10_000 });
  await expect(carta).toContainText('la scarico da solo appena c\'è');
  await expect(carta).not.toContainText('Riavvia e aggiorna');
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: 'ritirata' })).toBeVisible({ timeout: 10_000 });
  await home.screenshot({ path: `${SHOTS}/2120-home.png` });
  await scuro(home);
  await expect(home.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
  await home.screenshot({ path: `${SHOTS}/2120-home-scuro.png` });
  await carta.hover();
  await carta.getByText('Chiudi').click();
  await expect(carta).toHaveCount(0);
  await app.evaluate(() => globalThis.__filoUpdater.aggiornaRitirate());
  await expect(carta).toHaveCount(0);
});

// La rete lenta: la pulizia dei cookie finisce prima e richiama l'uscita, che non deve passare senza l'elenco.
test('uscendo da Filo si aspetta l\'elenco delle ritirate anche se il resto ha già finito', async ({ app }) => {
  const cartella = cartellaTemporanea('filo-uscita-ritirate-');
  const esito = join(cartella, 'uscita.json');
  const prima = await app.evaluate(({ app: elettron }, o) => {
    const fs = process.getBuiltinModule('fs');
    const U = globalThis.__filoUpdater;
    let letto = false;
    const { finto } = U.perProva({
      piattaforma: 'linux', versione: '0.3.11', cartella: o.cartella, appImage: `${o.cartella}/Filo.AppImage`, avvisoVero: false,
      ritirate: () => new Promise((r) => setTimeout(() => { letto = true; r(['0.3.12']); }, 1500)),
    });
    finto.emit('update-downloaded', { version: '0.3.12', downloadedFile: `${o.cartella}/Filo-0.3.12.AppImage` });
    // Su «quit» electron-updater legge se installare.
    elettron.on('quit', () => fs.writeFileSync(o.esito, JSON.stringify({ letto, installa: finto.autoInstallOnAppQuit })));
    const accesa = finto.autoInstallOnAppQuit;
    setTimeout(() => elettron.quit(), 50);
    return accesa;
  }, { cartella, esito });
  expect(prima, 'la versione scaricata si installerebbe alla chiusura').toBe(true);
  await expect.poll(() => (existsSync(esito) ? JSON.parse(readFileSync(esito, 'utf8')) : null), { timeout: 20_000 })
    .toEqual({ letto: true, installa: false });
});
