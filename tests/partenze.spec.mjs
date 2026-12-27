// La partenza di ogni impostazione la cambia l'owner da Filo (#3072): dalla Gestione e a parole, per chi non ha scelto.
// Firestore è un server finto (FILO_FIRESTORE_BASE) che applica le scritture vere dell'app e tiene il registro.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello } from './helpers/chatFinta.mjs';
import { apriScheda, ricaricaSu, GESTIONE } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from './helpers/confirm.mjs';

const { buildExportZip } = createRequire(import.meta.url)('../src/main/services/exportData.js');
const SHOTS = join(process.cwd(), 'tests', '.shots');
const RADICE = '/v1/projects/prova/databases/(default)/documents';

let server;
const stato = { partenze: {}, registro: [], letture: 0, scritture: 0 };

function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
}
const metti = (partenze) => { stato.partenze = toFs(partenze).mapValue.fields; };

function applica(writes) {
  for (const w of writes) {
    const nome = w.update.name.split('/documents/')[1];
    if (nome === 'config/models') {
      const voce = w.updateMask.fieldPaths[0].match(/^partenze\.`(.+)`$/)[1];
      const nuovo = w.update.fields.partenze.mapValue.fields[voce];
      if (nuovo) stato.partenze[voce] = nuovo; else delete stato.partenze[voce];
    } else {
      stato.registro.unshift({ name: `${RADICE.slice(4)}/${nome}`, fields: { ...w.update.fields, quando: { timestampValue: new Date().toISOString() } } });
    }
  }
}

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const percorso = decodeURIComponent(req.url.split('?')[0]);
    const rispondi = (n, o) => { res.writeHead(n, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const chi = req.headers.authorization === 'Bearer token-owner';
    if (percorso === `${RADICE}/config/models` && req.method === 'GET') {
      stato.letture += 1;
      return rispondi(200, { fields: { models: toFs({}), partenze: { mapValue: { fields: stato.partenze } } } });
    }
    if (percorso === `${RADICE}:commit`) {
      if (!chi) return rispondi(403, {});
      let corpo = '';
      for await (const pezzo of req) corpo += pezzo;
      stato.scritture += 1;
      applica(JSON.parse(corpo).writes);
      return rispondi(200, {});
    }
    if (percorso.startsWith(`${RADICE}/partenzeRegistro`)) {
      if (!chi) return rispondi(403, {});
      const id = percorso.slice(`${RADICE}/partenzeRegistro/`.length);
      return id ? rispondi(200, stato.registro.find((r) => r.name.endsWith(id))) : rispondi(200, { documents: stato.registro });
    }
    return rispondi(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:${server.address().port}${RADICE}`;
  mkdirSync(SHOTS, { recursive: true });
});

test.beforeEach(() => { Object.assign(stato, { partenze: {}, registro: [], letture: 0, scritture: 0 }); });

test.afterAll(async () => {
  delete process.env.FILO_FIRESTORE_BASE;
  await new Promise((r) => server.close(r));
});

const daOwner = (app) => app.evaluate(() => {
  const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
  ga.isAdmin = () => true;
  ga.getIdToken = async () => 'token-owner';
});
const rileggi = (app) => app.evaluate(() => process.getBuiltinModule('module')
  .createRequire(process.cwd() + '/src/main/main.js')('./services/defaultsStore').refresh());
const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const riga = (page, voce) => page.locator(`.mg-pz-riga[data-voce="${voce}"]`);

async function gestione(openTab) {
  const page = await openTab(GESTIONE);
  await apriScheda(page, 'partenze');
  await expect(riga(page, 'theme')).toBeVisible({ timeout: 15_000 });
  return page;
}

test('l\'owner cambia una partenza: la prende chi non ha scelto, la pagina aperta si aggiorna, il registro la annulla', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await daOwner(app);
  // Il tema l'ha scelto l'utente, la carta delle schede non l'ha mai toccata.
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#tabPreviewEnabled')).toBeChecked({ timeout: 10_000 });

  const g = await gestione(openTab);
  await g.screenshot({ path: join(SHOTS, 'partenze-gestione-chiaro.png') });
  await riga(g, 'tabPreview.enabled').locator('.mg-switch').click();
  await expect(g.locator('.mg-toast')).toContainText('Partenza cambiata per tutti', { timeout: 10_000 });
  await expect(riga(g, 'tabPreview.enabled').locator('.mg-pz-torna')).toHaveText(/nel codice: /);
  await expect(pref.locator('#tabPreviewEnabled')).not.toBeChecked({ timeout: 10_000 });
  expect((await impostazioni(app)).tabPreview.enabled).toBe(false);

  await riga(g, 'theme').locator('select').selectOption({ label: 'scuro' }, { force: true });
  await expect.poll(() => stato.partenze.theme).toEqual({ stringValue: 'dark' });
  await expect(riga(g, 'theme').locator('.mg-pz-torna')).toBeVisible();
  expect((await impostazioni(app)).theme, 'chi ha scelto tiene la sua scelta').toBe('light');

  // Il registro: quando, quale voce, da che valore a che valore; e ogni riga si annulla.
  await g.locator('#pzRegistro summary').click();
  const righe = g.locator('.mg-pz-cambio');
  await expect(righe).toHaveCount(2, { timeout: 10_000 });
  await expect(righe.nth(0)).toContainText(/tema.*: da .*\(codice\) a scuro/i);
  await expect(righe.nth(0).locator('.mg-pz-quando')).toHaveText(/\d+\/\d+\/\d{4}/);
  await g.screenshot({ path: join(SHOTS, 'partenze-gestione-registro.png') });
  await righe.nth(1).locator('button', { hasText: 'Annulla' }).click();
  await expect(righe).toHaveCount(3, { timeout: 10_000 });
  await expect(righe.nth(0)).toContainText('(annullo)');
  await expect(pref.locator('#tabPreviewEnabled')).toBeChecked({ timeout: 10_000 });
  expect(stato.partenze['tabPreview.enabled']).toBeUndefined();
});

test('un\'ora scritta cifra per cifra arriva a tutti una volta sola, intera', async ({ app, openTab }) => {
  await daOwner(app);
  const g = await gestione(openTab);
  const ora = riga(g, 'riflessione.ora').locator('input');
  await expect(ora).toHaveValue('22:00');
  await ora.scrollIntoViewIfNeeded();
  await ora.focus();
  // L'ordine delle caselle è quello della lingua del computer: 11 e 11, con la mattina dove c'è, non ne dipende.
  await g.keyboard.type('1111');
  await g.keyboard.press('a').catch(() => {});
  await expect(ora).toHaveValue('11:11');
  expect(stato.scritture, 'mentre si scrive non parte niente').toBe(0);
  await g.keyboard.press('Enter');
  await expect.poll(() => stato.partenze['riflessione.ora']).toEqual({ stringValue: '11:11' });
  expect(stato.scritture).toBe(1);
  await expect.poll(async () => (await impostazioni(app)).riflessione.ora).toBe('11:11');
  await g.screenshot({ path: join(SHOTS, 'partenze-gestione-ora.png') });
});

test('«Torna alla partenza» porta al valore dell\'owner, e da lì la voce lo segue', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
  metti({ theme: 'dark' });
  await rileggi(app);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await expect(page.locator('#theme')).toHaveValue('light', { timeout: 10_000 });
  await page.locator('#theme').locator('xpath=..').locator('.sn-select-button').first().click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible();
  await page.screenshot({ path: join(SHOTS, 'partenze-torna.png') });
  await menuDi(page).voce('Torna alla partenza').first().click();
  await expect(page.locator('#theme')).toHaveValue('dark', { timeout: 10_000 });
  metti({ theme: 'system' });
  await rileggi(app);
  await expect(page.locator('#theme')).toHaveValue('system', { timeout: 10_000 });
});

test('un valore remoto che non vale e una voce di sicurezza si scartano, e l\'owner lo legge in Gestione', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await daOwner(app);
  const prima = await impostazioni(app);
  metti({ theme: 'a pallini', 'costoModelli.soglia': 99999, 'autonomia.livello': 'totale', timerRingtoneVolume: 40 });
  await rileggi(app);
  const dopo = await impostazioni(app);
  expect([dopo.theme, dopo.costoModelli.soglia, dopo.autonomia]).toEqual([prima.theme, prima.costoModelli.soglia, prima.autonomia]);
  expect(prima.autonomia.livello).toBeTruthy();
  expect(dopo.timerRingtoneVolume, 'una voce buona accanto a una guasta vale').toBe(40);

  const g = await gestione(openTab);
  await expect(g.locator('#pzScartate p')).toHaveCount(3);
  await expect(g.locator('#pzScartate')).toContainText('a pallini');
  await expect(riga(g, 'autonomia.livello')).toContainText('Normale · solo con una versione nuova');
  await expect(riga(g, 'autonomia.livello').locator('input, select, button')).toHaveCount(0);
  await g.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await ricaricaSu(g, 'partenze');
  await expect(riga(g, 'theme')).toBeVisible({ timeout: 15_000 });
  await g.screenshot({ path: join(SHOTS, 'partenze-gestione-scuro.png') });

  // Nemmeno il messaggio diretto passa: il no sta nel main, non nella pagina.
  for (const [voce, valore] of [['security.blockPopups', false], ['security.cronologiaAppunti', true], ['appuntiDa', 'tutti'], ['riflessione.spesaMax', 20]]) {
    const no = await g.evaluate((m) => chrome.runtime.sendMessage({ type: SN_MSG.MSG.PARTENZE_CAMBIA, ...m }), { voce, valore });
    expect([voce, no.ok, /versione nuova/.test(no.error)]).toEqual([voce, false, true]);
  }
  expect(stato.scritture).toBe(0);

  await g.locator('#pzScartate p', { hasText: 'a pallini' }).locator('button').click();
  await expect(g.locator('#pzScartate p')).toHaveCount(2, { timeout: 10_000 });
  expect(stato.partenze.theme).toBeUndefined();
});

test('un backup di prima, con le impostazioni scritte tutte: porta le scelte, e il resto segue la partenza', async ({ app, openTab }, info) => {
  test.setTimeout(90_000);
  const intere = await app.evaluate(() => ({ ...structuredClone(globalThis.SN_CONST.DEFAULT_SETTINGS), theme: 'light' }));
  const zip = info.outputPath('prima.zip');
  writeFileSync(zip, buildExportZip({ settings: intere }));
  metti({ theme: 'dark', 'tabPreview.enabled': false });
  await rileggi(app);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
  const page = await openTab('filo://security/security.html');
  const esito = await page.evaluate(async () => {
    const { token } = await chrome.runtime.sendMessage({ type: SN_MSG.MSG.IMPORT_DATA_PREVIEW });
    return chrome.runtime.sendMessage({ type: SN_MSG.MSG.IMPORT_DATA_APPLY, token });
  });
  expect(esito.ok).toBe(true);
  const s = await impostazioni(app);
  expect([s.theme, s.tabPreview.enabled]).toEqual(['light', false]);
});

test('chi non è owner non legge e non scrive le partenze', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  for (const m of [{ t: 'PARTENZE_GET' }, { t: 'PARTENZE_CAMBIA', voce: 'theme', valore: 'dark' }, { t: 'PARTENZE_REGISTRO' }, { t: 'PARTENZE_ANNULLA', id: 'x' }]) {
    const r = await page.evaluate(({ t, ...altro }) => chrome.runtime.sendMessage({ type: SN_MSG.MSG[t], ...altro }), m);
    expect(r.ok, m.t).toBe(false);
  }
  expect(stato.scritture).toBe(0);
});

const perTutti = [
  { toolCalls: [{ id: 'p1', name: 'impostazioni', arguments: JSON.stringify({ azione: 'per_tutti', chiave: 'tema', valore: 'scuro' }) }] },
  { text: 'Ecco.' },
];

test('a parole: «metti il tema scuro come partenza per tutti» chiede all\'owner e poi scrive', async ({ app }) => {
  test.setTimeout(90_000);
  await daOwner(app);
  await modelloFinto(app, perTutti);
  const h = await home(app);
  await chiedi(h, 'metti il tema scuro come partenza per tutti');
  await expect(h.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  const testo = await confirmText(h);
  expect(testo).toMatch(/per tutti gli utenti/);
  expect(testo).toMatch(/a scuro/);
  expect(stato.scritture, 'niente prima del sì').toBe(0);
  await h.screenshot({ path: join(SHOTS, 'partenze-chat-conferma.png') });
  await clickConfirm(h, 'ok');
  await expect.poll(() => stato.partenze.theme, { timeout: 10_000 }).toEqual({ stringValue: 'dark' });
  await expect.poll(async () => (await impostazioni(app)).theme).toBe('dark');
  await expect.poll(async () => JSON.stringify((await chiamateAlModello(app)).at(-1)), { message: 'il modello sa cosa è cambiato', timeout: 10_000 }).toMatch(/tema → scuro/);
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('Ecco.', { timeout: 15_000 });
  await h.screenshot({ path: join(SHOTS, 'partenze-chat-fatto.png') });
});

test('a parole, chi non è owner: nessuna domanda e nessuna scrittura, il modello sa il perché', async ({ app }) => {
  test.setTimeout(90_000);
  await modelloFinto(app, perTutti);
  const h = await home(app);
  await chiedi(h, 'metti il tema scuro come partenza per tutti');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(1);
  expect(JSON.stringify((await chiamateAlModello(app)).at(-1))).toContain('solo l\'owner di Filo');
  await expect(h.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(stato.scritture).toBe(0);
});

test('le partenze arrivano con la lettura dei modelli: nessuna richiesta in più, e leggerle non pesa', async ({ app }) => {
  const t0 = Date.now();
  await expect.poll(() => stato.letture).toBeGreaterThan(0);
  expect(stato.letture, 'una lettura sola all\'avvio').toBe(1);
  const misura = () => app.evaluate(async () => {
    const P = process.getBuiltinModule('perf_hooks').performance;
    const da = P.now();
    for (let i = 0; i < 200; i += 1) await globalThis.SN_STORAGE.getSettings();
    return (P.now() - da) / 200;
  });
  const senza = await misura();
  metti(await app.evaluate(() => {
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI;
    return Object.fromEntries(E.APERTE.map((p) => {
      const v = E.voce(p);
      const c = E.partenzaDelCodice(p);
      return [p, v.tipo === 'si_no' ? !c : v.tipo === 'scelta' ? v.valori.find((x) => x !== c) : v.tipo === 'siti' ? ['uno.it'] : c];
    }));
  }));
  await rileggi(app);
  const con = await misura();
  test.info().annotations.push({ type: 'tempo', description: `getSettings: ${senza.toFixed(3)} ms senza partenze, ${con.toFixed(3)} ms con tutte; ${Date.now() - t0} ms la prova` });
  console.log(`getSettings ${senza.toFixed(3)} → ${con.toFixed(3)} ms`);
  expect(con).toBeLessThan(10);
});
