// #1414: le pagine dell'owner hanno un ingresso solo, Gestione. Modelli predefiniti è Impostazioni predefinite, Inviti e
// utenti è Utenti; dal menu Impostazioni la voce è sparita, i vecchi indirizzi portano alla sezione, e per chi non è
// owner i menu restano quelli di prima. Le prove del lavoro dentro le due schede stanno negli spec delle pagine
// (admin-defaults-*, wallet-owner-*), che da qui in poi le aprono in Gestione.

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { GESTIONE, apriScheda, ricaricaSu } from './helpers/gestione.mjs';
import { vociDellElenco } from './helpers/barra.mjs';

const SHOTS = 'tests/.shots';
const IMPOSTAZIONI_DI_TUTTI = ['Modelli', 'Altro', 'Sicurezza', 'Password', 'Trasparenza', 'Novità', 'Preferenze'];
const SOLO_OWNER = ['Gestione', 'Modelli predefiniti', 'Inviti e utenti', 'Feedback'];

const popupAperti = (app) => app.windows().filter((w) => { try { return !w.isClosed() && w.url().startsWith('data:text/html'); } catch (_) { return false; } });

async function vociDelMenu(app, shell, bottone) {
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      try { if (w.webContents.getURL().startsWith('data:text/html')) w.destroy(); } catch (_) {}
    }
  });
  await expect.poll(() => popupAperti(app).length).toBe(0);
  await shell.evaluate((id) => document.getElementById(id).click(), bottone);
  await expect.poll(() => popupAperti(app).length, { message: `il menu di ${bottone} non si è aperto` }).toBe(1);
  const popup = popupAperti(app)[0];
  await popup.waitForSelector('.item .lbl');
  return popup.locator('.item .lbl').allInnerTexts();
}

// La shell e la barra credono di avere davanti l'owner: basta a decidere le voci, che è quello che si guarda qui.
async function daOwner(app, owner) {
  await app.evaluate(({ BrowserWindow }, o) => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    M._cache[k].exports.isAdmin = () => o;
    for (const w of BrowserWindow.getAllWindows()) {
      w.webContents.send('filo:broadcast', { type: 'auth_changed', profile: o ? { name: 'Owner', email: 'owner@prova.test' } : null, isAdmin: o });
    }
  }, owner);
}

async function apriIndirizzo(app, shell, url) {
  const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  expect(aperta && aperta.id, `nessuna scheda per ${url}`).toBeTruthy();
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, aperta.id, (w) => w.url().startsWith(GESTIONE))),
    { message: `${url} non è arrivato in Gestione`, timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return page;
}

test('da owner il menu Impostazioni non ha più Modelli predefiniti e il «+» della barra porta a Gestione; per gli altri niente di tutto questo', async ({ app, shell }) => {
  expect(await vociDelMenu(app, shell, 'nav-settings')).toEqual(IMPOSTAZIONI_DI_TUTTI);
  const diTutti = await vociDellElenco(app);
  expect(diTutti).toContain('Editor');
  for (const fuori of SOLO_OWNER) expect(diTutti).not.toContain(fuori);

  await daOwner(app, true);
  expect(await vociDelMenu(app, shell, 'nav-settings')).toEqual(IMPOSTAZIONI_DI_TUTTI);
  // «Feedback» era la vecchia posta, tolta (#1051): Gestione la sostituisce.
  await expect.poll(async () => (await vociDellElenco(app)).filter((v) => !diTutti.includes(v))).toContain('Gestione');
  for (const fuori of SOLO_OWNER.filter((v) => v !== 'Gestione')) expect(await vociDellElenco(app)).not.toContain(fuori);

  // Tornato utente comune, tutto come prima.
  await daOwner(app, false);
  expect(await vociDelMenu(app, shell, 'nav-settings')).toEqual(IMPOSTAZIONI_DI_TUTTI);
  await expect.poll(() => vociDellElenco(app)).toEqual(diTutti);
});

const aspettaAperta = (page, tab) => page.waitForFunction((t) => window.__mgTest && window.__mgTest.scheda() === t, tab, { timeout: 10_000 });

test('i vecchi indirizzi di Modelli predefiniti e di Inviti e utenti aprono Gestione sull’app giusta', async ({ app, shell }) => {
  const casi = [
    { url: 'filo://admin-defaults/admin-defaults.html', tab: 'predefiniti', porta: '#sec-denied' },
    { url: 'filo://credits/owner.html', tab: 'utenti', porta: '#ownerDenied' },
  ];
  for (const c of casi) {
    const page = await apriIndirizzo(app, shell, c.url);
    await aspettaAperta(page, c.tab);
    await expect(page.locator(`#panel-${c.tab}`), c.url).toBeVisible();
    // La scheda ha risposto davvero: a chi non è owner dice che è dell'owner, invece di restare vuota.
    await expect(page.locator(c.porta), c.url).toBeVisible({ timeout: 10_000 });
    // L'indirizzo torna pulito: ricaricando, Gestione si riapre con la sua regola e non su un indirizzo vecchio.
    await expect.poll(() => page.url()).toBe(GESTIONE);
  }
  // Anche un indirizzo che nomina la sezione dentro Gestione già aperta ci porta.
  const page = await apriIndirizzo(app, shell, GESTIONE);
  await page.evaluate(() => { location.hash = '#utenti'; });
  await aspettaAperta(page, 'utenti');
  await expect(page.locator('#panel-utenti')).toBeVisible();
});

// #1051: la vecchia posta dei feedback è tolta; una scheda riaperta, un collegamento o /feedback dell'owner portano a Gestione.
test('il vecchio indirizzo della posta dei feedback e /feedback dell\'owner aprono Gestione sui feedback', async ({ app, shell, openTab }) => {
  const schedeSu = (prefisso) => app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()
    .flatMap((w) => (w._filoTabs?.tabs || []).map((t) => String(t.url || ''))).filter((u) => u.startsWith(p)).length, prefisso);
  // Prima l'indirizzo vecchio, con Gestione chiusa: una scheda già aperta su Gestione verrebbe solo riportata davanti.
  expect(await schedeSu(GESTIONE)).toBe(0);
  const page = await apriIndirizzo(app, shell, 'filo://feedback/feedback.html');
  // La prima volta Gestione si apre su ciò che aspetta l'owner.
  await aspettaAperta(page, 'waiting');
  await expect.poll(() => page.url()).toBe(GESTIONE);
  await shell.evaluate(async (g) => {
    for (const t of (await window.filoShell.tabs.snapshot()).tabs) if (String(t.url || '').startsWith(g)) await window.filoShell.tabs.close(t.id);
  }, GESTIONE);
  await expect.poll(() => schedeSu(GESTIONE)).toBe(0);

  const prima = await schedeSu(GESTIONE);
  const home = await openTab('filo://newtab/');
  await home.waitForFunction(() => !!window.SN_DASH_COMANDI);
  // Lo stato d'accesso letto all'avvio della home arriva quando vuole: la home resta dell'owner qualunque cosa dica dopo.
  await home.evaluate(() => {
    const C = window.SN_DASH_COMANDI;
    const imposta = C.setOwner;
    C.setOwner = () => imposta(true);
    imposta(true);
  });
  const input = home.locator('#dashInput, #input, textarea').first();
  await input.fill('/feedback');
  await input.press('Enter');
  await expect.poll(() => schedeSu(GESTIONE), { message: '/feedback dell\'owner non ha aperto Gestione', timeout: 10_000 }).toBe(prima + 1);
  expect(await schedeSu('filo://feedback/')).toBe(0);
});

// Le risposte del main per un owner, finte: la scheda si prova come la vede lui, e si registra cosa chiede.
function mainDaOwner({ config }) {
  window.__sent = [];
  const overview = {
    // La forma della vista del server dei posti (#3148).
    config: { limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, giorniPostoAttivo: 14, giorniPostoMaiUsato: 1, postiNuoviPerRete: 3,
      sogliaFrenoComunePct: 10, invitesMaxUses: 3, moltiplicatore: 3, margineFinitoUsd: 5,
      chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: true },
    limiteProposto: 11.08,
    posti: { attivi: 2, totali: 2, massimi: 25, inAttesa: 0 },
    ownerInvites: [],
    users: [
      { pseudonym: 'abcdef0123456789', limiteUsd: 11, usoUsd: 3, attivo: true, entrata: 'libero', createdAt: '2026-10-01T08:00:00.000Z' },
      { pseudonym: '0123456789abcdef', limiteUsd: 11, usoUsd: 0, attivo: true, entrata: 'libero', createdAt: '2026-10-02T08:00:00.000Z' },
    ],
  };
  const stub = async (msg) => {
    window.__sent.push(msg);
    switch (msg.type) {
      case 'wallet_state': return { ok: true, isOwner: true, hasWallet: false };
      case 'wallet_owner_overview': return { ok: true, overview };
      case 'defaults_get': return { ok: true, config };
      case 'defaults_update': return { ok: true, config: { ...config, ...(msg.config || {}) } };
      case 'default_models_list': return { ok: true, provider: 'openrouter', items: [] };
      case 'default_providers_list': return { ok: true, items: [] };
      default: return { ok: true };
    }
  };
  if (window.chrome && window.chrome.runtime) window.chrome.runtime.sendMessage = stub;
  else window.chrome = { runtime: { sendMessage: stub } };
}

const CONFIG = {
  apiKeysPresent: { openrouter: true },
  modelRegistry: { esistente: { provider: 'openrouter', model: 'vendor/gia-salvato' } },
  models: { explain: 'esistente' },
  excludedProviders: [],
};

test('in Gestione le due schede funzionano come le pagine di prima: i numeri si leggono e un modello predefinito si salva', async ({ openTab }) => {
  const page = await openTab(GESTIONE);
  await page.addInitScript(mainDaOwner, { config: CONFIG });
  await ricaricaSu(page, 'utenti');
  const utenti = page.locator('#ownerNumeri .sn-wallet-numero').first();
  await expect(page.locator('#ownerSection')).toBeVisible({ timeout: 10_000 });
  await expect(utenti).toContainText('2');
  await expect(utenti).toContainText('posti attivi su 25');
  await expect(page.locator('#ownerUsers tbody tr.sn-wallet-user')).toHaveCount(2);

  await apriScheda(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 10_000 });
  // Il titolo della scheda resta «Gestione»: la scheda spostata non lo riscrive.
  expect(await page.title()).toBe('Filo — Gestione');

  // Il menu delle catene propone i soprannomi di questa pagina, non quelli dei Modelli di supporto che stanno accanto.
  await page.evaluate(() => {
    const dl = document.getElementById('nicknames-list');
    const o = document.createElement('option');
    o.value = 'solo-dei-giudici';
    dl.appendChild(o);
  });
  const cella = page.locator('#modelsGrid > div').filter({ has: page.locator('.sn-chain-input') }).first();
  const campo = cella.locator('.sn-chain-input').first();
  await campo.click();
  await campo.fill('');
  const pop = cella.locator('.sn-chain-pop');
  await expect(pop.locator('.sn-select-option', { hasText: 'esistente' })).toBeVisible();
  await expect(pop.locator('.sn-select-option', { hasText: 'solo-dei-giudici' })).toHaveCount(0);
  await campo.press('Escape');

  // Una modifica a un modello predefinito parte col salvataggio.
  const riga = page.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head)').first();
  await riga.locator('.sn-model-id').fill('vendor/nuovo-modello');
  await page.click('#saveBtn');
  await expect.poll(() => page.evaluate(() => window.__sent.filter((m) => m.type === 'defaults_update').length)).toBe(1);
  const upd = await page.evaluate(() => window.__sent.find((m) => m.type === 'defaults_update'));
  expect(upd.config.modelRegistry.esistente.model).toBe('vendor/nuovo-modello');
  await expect(page.locator('#saveStatus')).not.toBeEmpty();
  await expect(page.locator('#saveStatus')).not.toHaveClass(/sn-error/);

  // Le due app, chiaro e scuro.
  mkdirSync(SHOTS, { recursive: true });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => window.SN_PAGE_BOOTSTRAP.applyTheme(t), tema);
    for (const tab of ['predefiniti', 'utenti']) {
      await apriScheda(page, tab);
      await page.screenshot({ path: `${SHOTS}/manage-pagine-owner-${tab}-${tema}.png` });
    }
  }
});
