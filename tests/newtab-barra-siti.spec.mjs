// #2711 — i siti e i programmi dell'utente (#1803) sono app della griglia della home, accanto a quelle di Filo; la
// freccia che ripiegava la chat non c'è più (#2872). Ogni prova rifà i gesti dell'utente: un collegamento che c'era sopra
// il campo ora sta nella griglia; una scheda trascinata sulla griglia diventa un'app che resta al riavvio, si apre col
// clic, si elimina e si rimette; Filo la cambia a parole; un programma lasciato lì parte al clic. Foto in tests/.shots/.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { home as homeAperta, modelloFinto, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { grigliaDiPrima } from './helpers/tastiHome.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { createRequire } from 'node:module';

const { buildExportZip } = createRequire(import.meta.url)('../src/main/services/exportData.js');

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '.shots');
const scatta = async (page, nome) => {
  try { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `newtab-barra-siti-${nome}.png`) }); } catch (_) {}
};

// La griglia coi posti vuoti di chi l'aveva già sistemata (#4310): quella di partenza è piena.
async function home(app) {
  const ricarica = await grigliaDiPrima(app);
  const page = await homeAperta(app);
  if (!ricarica) return page;
  await page.reload();
  return homeAperta(app);
}

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs);
const attiva = (shell, id) => shell.evaluate((i) => window.filoShell.tabs.activate(i), id);

// Le app della griglia (#2781) e, fra loro, i collegamenti dell'utente.
const GRIGLIA = '#altro .dash-altro-griglia.vista';
const collegamenti = (page) => page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento]`);
const collegamento = (page, nome) => page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][aria-label="${nome}"]`);
const nomiInGriglia = (page) => collegamenti(page).evaluateAll((l) => l.map((n) => n.getAttribute('aria-label')));
const postoDi = (page, nome) => collegamento(page, nome).evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella));

async function linguetta(shell, id) {
  return shell.evaluate((i) => {
    const r = document.querySelector(`.tab[data-id="${i}"]`).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, id);
}
// Il punto di un elemento della scheda davanti, nei px della barra delle schede.
async function puntoInPagina(app, page, selettore) {
  const r = await page.locator(selettore).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.left + Math.min(24, b.width / 2), y: b.top + Math.min(24, b.height / 2) };
  });
  const v = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
    const tm = w._filoTabs;
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    return { b: t.view.getBounds(), z: t.view.webContents.getZoomFactor() || 1, zs: w.webContents.getZoomFactor() || 1 };
  });
  return { x: (v.b.x + r.x * v.z) / v.zs, y: (v.b.y + r.y * v.z) / v.zs };
}
// Una scheda presa dalla fila col mouse vero e lasciata sulla griglia delle app della home (su `dove`, se c'è).
async function lasciaSullaGriglia(app, shell, page, idScheda, dove = '#altro') {
  const verso = await puntoInPagina(app, page, dove);
  const da = await linguetta(shell, idScheda);
  await shell.mouse.move(da.x, da.y);
  await shell.mouse.down();
  await shell.mouse.move(da.x + 8, da.y, { steps: 2 });
  await shell.mouse.move(verso.x, verso.y, { steps: 8 });
  await shell.mouse.up();
}
// Come le Preferenze: dalla porta delle impostazioni, che le annuncia alle pagine aperte.
const imposta = (page, settings) => page.evaluate((s) => new Promise((ok) => chrome.runtime.sendMessage(
  { type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: s }, ok)), settings);
const salvate = (app) => app.evaluate(async () => (await chrome.storage.local.get('filo_barra_siti')).filo_barra_siti || []);
async function conCollegamenti(app, voci) {
  await grigliaDiPrima(app);
  await app.evaluate(async (_e, v) => { await chrome.storage.local.set({ filo_barra_siti: v }); }, voci);
  const page = await home(app);
  await page.reload();
  return home(app);
}

async function homeConScheda(app, shell, openTab, testServer, titolo) {
  const url = testServer.html(`<title>${titolo}</title><p>${titolo}</p>`);
  await openTab(url);
  const sorgente = (await schede(shell)).find((t) => t.url === url).id;
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await attiva(shell, casa.id);
  const page = await home(app);
  return { page, url, sorgente };
}

test('#2711 un sito che stava sopra il campo della chat ora è un\'app della griglia, accanto a quelle di Filo', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const page = await conCollegamenti(app, [{ id: 'yt', tipo: 'sito', url: 'https://www.youtube.com/', nome: 'YouTube', icona: '' }]);
  const yt = collegamento(page, 'YouTube');
  await expect(yt).toBeVisible();
  // Nella stessa griglia delle app di Filo, non sopra il campo.
  await expect(page.locator(`${GRIGLIA} .dash-altro-app[data-id="impostazioni"]`)).toBeVisible();
  await expect(page.locator('#center [data-collegamento]')).toHaveCount(0);
  await expect(yt).toHaveAttribute('title', 'YouTube\nhttps://www.youtube.com/');
  await expect(yt.locator('.dash-altro-nome')).toHaveText('YouTube');
  // Ha il suo posto nella disposizione salvata, come ogni app.
  const posto = await postoDi(page, 'YouTube');
  expect(await app.evaluate(async () => globalThis.SN_CARTE_HOME.vista((await chrome.storage.local.get('filo_carte_home')).filo_carte_home))).toContain('sito:yt');
  expect(posto).toBeGreaterThan(0);
  await scatta(page, 'griglia');
  // Il clic apre il sito in una scheda nuova.
  const prima = (await schede(shell)).length;
  await yt.click();
  await expect.poll(async () => (await schede(shell)).length, { timeout: 8000 }).toBe(prima + 1);
});

test('#1657 una scheda trascinata sulla griglia diventa un\'app: resta al riavvio, il clic apre il sito, si elimina e si rimette al suo posto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const { page, url, sorgente } = await homeConScheda(app, shell, openTab, testServer, 'Ricette di casa');

  // (1) Il rilascio sulla griglia: l'app col nome della scheda, nel posto in cui la si lascia (non nel primo libero).
  const vuote = page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`);
  const scelto = await vuote.nth(2).getAttribute('data-cella');
  await lasciaSullaGriglia(app, shell, page, sorgente, `${GRIGLIA} > .dash-altro-cella[data-cella="${scelto}"]`);
  const voce = collegamento(page, 'Ricette di casa');
  await expect(voce).toHaveCount(1, { timeout: 5000 });
  await expect.poll(() => postoDi(page, 'Ricette di casa')).toBe(Number(scelto));
  await expect(voce).toHaveAttribute('title', `Ricette di casa\n${url}`);
  expect((await salvate(app)).map((v) => v.url)).toEqual([url]);
  // Il campo della chat non ha ricevuto la scheda: è andata dove è stata lasciata.
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(0);

  // (2) Riavvio della pagina: l'app è ancora lì, nello stesso posto.
  const posto = await postoDi(page, 'Ricette di casa');
  await page.reload();
  const dopo = await home(app);
  await expect(collegamento(dopo, 'Ricette di casa')).toBeVisible();
  expect(await postoDi(dopo, 'Ricette di casa')).toBe(posto);

  // (3) Il clic apre il sito in una scheda.
  const quante = async () => (await schede(shell)).filter((t) => t.url === url).length;
  const prima = await quante();
  await collegamento(dopo, 'Ricette di casa').click();
  await expect.poll(quante, { timeout: 8000 }).toBe(prima + 1);

  // (4) Tasto destro → Elimina: sparisce dalla griglia e dal disco; «Rimetti» dell'avviso lo riporta al suo posto.
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await attiva(shell, casa.id);
  const p = await home(app);
  await collegamento(p, 'Ricette di casa').click({ button: 'right' });
  const menu = menuDi(p);
  await expect(menu.principale).toBeVisible();
  const voci = await menu.vociScritte();
  for (const v of ['Apri Ricette di casa', 'Rinomina…', 'Copia l\'indirizzo', 'Togli dalla griglia', 'Elimina']) expect(voci).toContain(v);
  await scatta(p, 'menu-collegamento');
  await menu.scegli('Elimina');
  await expect(collegamento(p, 'Ricette di casa')).toHaveCount(0);
  await expect.poll(() => salvate(app)).toEqual([]);
  await expect(p.locator('#dashFlash')).toContainText('Ricette di casa eliminato');
  await p.locator('#dashFlash .dash-flash-azione', { hasText: 'Rimetti' }).click();
  await expect(collegamento(p, 'Ricette di casa')).toBeVisible();
  await expect.poll(() => postoDi(p, 'Ricette di casa')).toBe(posto);
  await expect.poll(async () => (await salvate(app)).map((v) => v.url)).toEqual([url]);
});

test('#1657 «Aggiungi sito…» dal «+» e da un posto vuoto, rinomina, sposta trascinando, mettilo nel «+» e rimettilo', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  // Dal tasto destro sul «+».
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito…');
  await page.locator('.dash-collegamento-campo input').fill('wikipedia.org');
  await page.keyboard.press('Enter');
  await expect(collegamento(page, 'wikipedia.org')).toBeVisible();
  // Un indirizzo che non è un sito resta fuori e lo dice; Esc chiude il campo senza aggiungere.
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito…');
  await page.locator('.dash-collegamento-campo input').fill('javascript:alert(1)');
  await page.keyboard.press('Enter');
  await expect(page.locator('#dashFlash')).toContainText('non è l\'indirizzo di un sito');
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito…');
  await page.locator('.dash-collegamento-campo input').fill('example.org');
  await page.keyboard.press('Escape');
  await expect(page.locator('.dash-collegamento-campo')).toHaveCount(0);
  expect((await salvate(app)).length).toBe(1);

  // Dal tasto destro su un posto vuoto: il sito va proprio lì.
  const vuoto = page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`).last();
  const qui = Number(await vuoto.getAttribute('data-cella'));
  await vuoto.click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito…');
  await page.locator('.dash-collegamento-campo input').fill('example.org');
  await page.keyboard.press('Enter');
  await expect(collegamento(page, 'example.org')).toBeVisible();
  await expect.poll(() => postoDi(page, 'example.org')).toBe(qui);

  // Rinomina dal tasto destro: un nome con markup resta testo.
  await collegamento(page, 'example.org').click({ button: 'right' });
  await menuDi(page).scegli('Rinomina…');
  await page.locator('.dash-collegamento-campo input').fill('<b>Esempio</b>');
  await page.keyboard.press('Enter');
  await expect(collegamento(page, '<b>Esempio</b>')).toBeVisible();
  await expect(page.locator('#altro b')).toHaveCount(0);

  // Trascinato sopra un'app di Filo ne prende il posto, e lei prende quello lasciato.
  const daEsempio = await postoDi(page, '<b>Esempio</b>');
  await collegamento(page, '<b>Esempio</b>').dragTo(page.locator(`${GRIGLIA} .dash-altro-app[data-id="cerca"]`));
  await expect.poll(() => postoDi(page, '<b>Esempio</b>')).toBe(0);
  await expect.poll(() => page.locator(`${GRIGLIA} .dash-altro-app[data-id="cerca"]`).evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella))).toBe(daEsempio);

  // Nel «+» e di nuovo in vista, come ogni app.
  await collegamento(page, 'wikipedia.org').click({ button: 'right' });
  await menuDi(page).scegli('Togli dalla griglia');
  await expect(collegamento(page, 'wikipedia.org')).toHaveCount(0);
  await page.locator('#altroPiu').click();
  const fuori = page.locator('#altroFuori .dash-altro-app[aria-label="wikipedia.org"]');
  await expect(fuori).toBeVisible();
  await scatta(page, 'nel-piu');
  await fuori.click({ button: 'right' });
  await menuDi(page).scegli('Metti nella griglia');
  await expect(collegamento(page, 'wikipedia.org')).toBeVisible();
  expect((await salvate(app)).map((v) => v.nome)).toEqual(['wikipedia.org', '<b>Esempio</b>']);
});

test('#2872 sopra il campo non c\'è più la freccia: la chat si vede sempre, anche a chi l\'aveva ripiegata', async ({ app }) => {
  test.setTimeout(60_000);
  let p = await conCollegamenti(app, [{ id: 'b', tipo: 'sito', url: 'https://www.youtube.com/', nome: 'YouTube', icona: '' }]);
  await modelloFinto(app, [{ text: 'Eccomi, ti sento.' }]);
  try {
    await p.locator('#input').fill('ci sei?');
    await p.locator('#sendBtn').click();
    await expect(p.locator('.dash-bubble-filo', { hasText: 'Eccomi, ti sento.' })).toBeVisible({ timeout: 10_000 });
  } finally { await ripristina(app); }
  // Chi aveva ripiegato la chat con la versione di prima ha l'impostazione salvata: riaperta la home, la vede lo stesso.
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ chatRipiegata: true }); });
  await p.reload();
  p = await home(app);
  await expect(p.locator('.dash-bubble-filo', { hasText: 'Eccomi, ti sento.' })).toBeVisible({ timeout: 10_000 });
  // Fra la conversazione e il campo nessun tasto: la freccia è sparita, le app restano nella griglia.
  await expect(p.locator('#ripiegaChat, .dash-ripiega')).toHaveCount(0);
  await expect(collegamento(p, 'YouTube')).toBeVisible();
  // La conversazione scende fino al campo: la fila della freccia ne teneva lontana 36 px in più.
  const chat = await p.locator('#threadView').boundingBox();
  const campo = await p.locator('#inputForm').boundingBox();
  expect(campo.y - (chat.y + chat.height)).toBeLessThan(40);
  await scatta(p, 'senza-freccia');
  await imposta(p, { theme: 'dark' });
  await expect(p.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
  await scatta(p, 'senza-freccia-scura');
  await imposta(p, { theme: 'light' });
});

test('#2711 a parole: Filo aggiunge un sito fra le app, lo sposta in cima e in un posto', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'b1', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'aggiungi', elemento: 'youtube.com', nome: 'YouTube' }) }] },
    { text: 'Fatto, YouTube è fra le app.' },
    { toolCalls: [{ id: 'b2', name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'sposta', elemento: 'YouTube', verso: 'cima' }) }] },
    { text: 'In cima.' },
    { toolCalls: [{ id: 'b3', name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta: 'YouTube', posto: 5 }) }] },
    { text: 'Al quinto posto.' },
  ]);
  try {
    await page.locator('#input').fill('aggiungi youtube alle app');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'YouTube è fra le app' })).toBeVisible({ timeout: 10_000 });
    await expect(collegamento(page, 'YouTube')).toBeVisible();
    expect((await salvate(app)).map((v) => v.url)).toEqual(['https://youtube.com/']);
    await page.locator('#input').fill('mettilo in cima');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'In cima.' })).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => postoDi(page, 'YouTube')).toBe(0);
    await expect(page.locator('#bubbles')).toContainText('Spostato fra le app della home · YouTube');
    // Anche dalla porta delle carte, col nome che l'utente vede.
    await page.locator('#input').fill('mettilo al quinto posto');
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Al quinto posto.' })).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => postoDi(page, 'YouTube')).toBe(4);
    // A turno finito le righe stanno nel riassunto chiuso «Ha sistemato…»: si contano anche lì dentro.
    await expect.poll(() => page.locator('#bubbles').textContent().then((t) => (t.match(/Spostato fra le app della home · YouTube/g) || []).length)).toBe(2);
    // Il modello vede il collegamento col suo nome, al suo posto.
    const viste = (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool').map((m) => String(m.content)).join('\n');
    expect(viste).toContain('YouTube');
    expect(viste).not.toMatch(/sito:/);
  } finally { await ripristina(app); }
});

// La riga la scrive la home mentre Filo lavora, coi moduli che la pagina carica: qui, non nel main, si legge il sinonimo.
test('#1803.2 nella chat della home la riga dice cosa è successo alle app: messo, già lì, letti, tolto', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const metti = { operazione: 'metti', elemento: 'youtube.com', nome: 'YouTube' };
  const turni = [
    ['metti youtube fra le app', metti, 'Messo fra le app della home · YouTube'],
    ['rimettilo', metti, 'È già fra le app della home · YouTube'],
    ['quali siti ho?', { operazione: 'leggi' }, 'Letti i collegamenti della home'],
    ['toglilo', { operazione: 'rimuovi', elemento: 'YouTube' }, 'Tolto dalle app della home · YouTube'],
  ];
  await modelloFinto(app, turni.flatMap(([, args], i) => [
    { toolCalls: [{ id: `r${i}`, name: 'BARRA_SITI', arguments: JSON.stringify(args) }] },
    { text: `Risposta ${i}.` },
  ]));
  try {
    for (const [i, [chiesto, , riga]] of turni.entries()) {
      await page.locator('#input').fill(chiesto);
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: `Risposta ${i}.` })).toHaveCount(1, { timeout: 10_000 });
      await expect(page.locator('#bubbles')).toContainText(riga);
    }
    await expect(collegamenti(page)).toHaveCount(0);
    await expect(page.locator('#bubbles')).not.toContainText('barra dei siti');
    await scatta(page, 'righe-chat');
  } finally { await ripristina(app); }
});

// La riga, il riassunto del blocco e l'esito che torna a Filo leggono tutti l'esito della mossa, anche da riaperta.
test('#1803.2 una mossa a parole che lascia le app com\'erano: né la riga, né il riassunto, né Filo la dicono fatta', async ({ app }) => {
  test.setTimeout(120_000);
  let page = await conCollegamenti(app, [
    { id: 'yt', tipo: 'sito', url: 'https://youtube.com/', nome: 'YouTube', icona: '' },
    { id: 'gm', tipo: 'sito', url: 'https://mail.google.com/', nome: 'Gmail', icona: '' },
  ]);
  // YouTube già nel primo posto: spostarlo in cima non cambia niente.
  await app.evaluate(async () => {
    const K = 'filo_carte_home';
    const l = (await chrome.storage.local.get(K))[K];
    await chrome.storage.local.set({ [K]: globalThis.SN_CARTE_HOME.applica(l, { tipo: 'sposta', carta: 'sito:yt', cella: 0 }).layout });
  });
  const turni = [
    ['rinomina YouTube in YouTube', { operazione: 'rinomina', elemento: 'YouTube', nome: 'YouTube' }, 'Ha già quel nome fra le app della home · YouTube'],
    ['sposta YouTube in cima', { operazione: 'sposta', elemento: 'YouTube', verso: 'cima' }, 'È già a quel posto fra le app della home · YouTube'],
    ['rimetti youtube fra le app', { operazione: 'aggiungi', elemento: 'youtube.com', nome: 'Tubo' }, 'È già fra le app della home · YouTube'],
    ['rinomina YouTube in Video', { operazione: 'rinomina', elemento: 'YouTube', nome: 'Video' }, 'Rinominato fra le app della home · Video'],
  ];
  await modelloFinto(app, turni.flatMap(([, args], i) => [
    { toolCalls: [{ id: `v${i}`, name: 'BARRA_SITI', arguments: JSON.stringify(args) }] },
    { text: `Risposta ${i}.` },
  ]));
  let esiti = [];
  try {
    for (const [i, [chiesto, , riga]] of turni.entries()) {
      await page.locator('#input').fill(chiesto);
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: `Risposta ${i}.` })).toHaveCount(1, { timeout: 15_000 });
      await expect(page.locator('#bubbles')).toContainText(riga);
    }
    // A blocco chiuso resta il riassunto: «Ha sistemato» solo dove i collegamenti sono cambiati davvero.
    await expect(page.locator('#bubbles')).not.toContainText('Messo fra le app');
    await expect.poll(() => page.locator('#bubbles').innerText().then((t) => (t.match(/Ha sistemato i collegamenti della home/g) || []).length)).toBe(1);
    expect((await salvate(app)).map((v) => v.nome)).toEqual(['Video', 'Gmail']);
    await expect(collegamento(page, 'Video')).toBeVisible();
    await page.locator('.dash-activity-head').first().click().catch(() => {});
    await scatta(page, 'gia-cosi');
    esiti = (await chiamateAlModello(app)).at(-1).filter((m) => m.role === 'tool').map((m) => String(m.content));
  } finally { await ripristina(app); }
  expect(esiti).toHaveLength(4);
  for (const e of esiti.slice(0, 3)) expect(e).toMatch(/^Non cambiato niente: /);
  expect(esiti[2]).toContain('È già fra le app della home');
  expect(esiti[3]).toMatch(/^Eseguita: Rinominato/);

  // Riaperta, le mosse senza effetto restano non fatte, come «Sei già nella home» (#553.15): la riga detta in diretta,
  // con la sua icona e senza l'avviso di un guasto; il modello le rilegge come non fatte.
  const chat = (await app.evaluate(() => globalThis.SN_FILO_CHATS.list()))
    .find((c) => !c.app && c.messages.some((m) => m.text === 'rinomina YouTube in YouTube'));
  expect(chat).toBeTruthy();
  const archiviate = chat.messages.filter((m) => m.role !== 'user').flatMap((m) => m.esiti || [])
    .filter((v) => v.type === 'BARRA_SITI');
  expect(archiviate.map((v) => [v.esito, v.senzaEffetto === true])).toEqual([
    ['fallito', true], ['fallito', true], ['fallito', true], ['fatto', false],
  ]);
  const perModello = await app.evaluate((_e, v) => globalThis.SN_ESITO.perModello(v), archiviate);
  expect((String(perModello).match(/NON fatta, non ha cambiato niente/g) || []).length).toBe(3);
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
  page = await home(app);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
  for (const [, , riga] of turni) await expect(page.locator('#bubbles')).toContainText(riga, { timeout: 10_000 });
  for (const [, , riga] of turni.slice(0, 3)) {
    const r = page.locator('.dash-esiti-archiviati .dash-activity-row', { hasText: riga });
    await expect(r).toHaveCount(1);
    await expect(r.locator('.dash-activity-row-icon:has(svg)')).toHaveAttribute('data-icona', 'pin');
    await expect(r).not.toContainText(/non riuscit|⚠/i);
  }
  const testo = await page.locator('#bubbles').innerText();
  expect((testo.match(/Ha sistemato i collegamenti della home/g) || []).length).toBeLessThanOrEqual(1);
  expect(testo).not.toContain('Messo fra le app');
});

test('#2711 tanti collegamenti: quelli che non stanno nella griglia sono tutti nel «+»; Canc lo mette lì; trascinato nel campo scrive l\'indirizzo', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await conCollegamenti(app, Array.from({ length: 40 }, (_, i) => ({ id: `v${i}`, tipo: 'sito', url: `https://sito${i}.example.org/`, nome: `Sito ${i}`, icona: '' })));
  await expect(collegamenti(page)).not.toHaveCount(0);
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori .dash-altro-app[data-collegamento]')).toHaveCount(40);
  await expect(page.locator('#altroFuori .dash-altro-app[aria-label="Sito 39"]')).toBeVisible();
  await page.locator('#altroPiu').click();

  // A griglia piena un sito nuovo va nel «+» chiuso: l'avviso dice dove, o il gesto sembrerebbe non riuscito.
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito');
  await page.locator('.dash-collegamento-campo input').fill('youtube.com');
  await page.locator('.dash-collegamento-campo input').press('Enter');
  await expect(page.locator('#dashFlash')).toContainText('youtube.com è nel «+»');

  // Canc sull'app col fuoco la mette nel «+», come ogni app: non la cancella.
  await collegamento(page, 'Sito 0').focus();
  await page.keyboard.press('Delete');
  await expect(collegamento(page, 'Sito 0')).toHaveCount(0);
  expect((await salvate(app)).length).toBe(41);

  // Trascinata nel campo di scrittura: ci scrive l'indirizzo, e resta fra le app.
  await collegamento(page, 'Sito 1').dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/https:\/\/sito1\.example\.org\//);
  await expect(collegamento(page, 'Sito 1')).toHaveCount(1);
});

// #2711.2 — a griglia piena un sito lasciato sopra un'app ne prende il posto: l'app è nel «+», e l'avviso lo dice.
test('#2711.2 a griglia piena una scheda lasciata su Memorie e un indirizzo lasciato sui Download: le app spostate sono nel «+», e l\'avviso le nomina', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await conCollegamenti(app, Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' })));
  const { page, url, sorgente } = await homeConScheda(app, shell, openTab, testServer, 'Ricette di casa');
  await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0);
  const cellaDi = (id) => page.locator(`${GRIGLIA} > .dash-altro-cella:has(> [data-id="${id}"])`);
  const memorie = Number(await cellaDi('cronologia').getAttribute('data-cella'));
  await lasciaSullaGriglia(app, shell, page, sorgente, `${GRIGLIA} > .dash-altro-cella[data-cella="${memorie}"]`);
  await expect.poll(() => postoDi(page, 'Ricette di casa'), { timeout: 8000 }).toBe(memorie);
  await expect(cellaDi('cronologia')).toHaveCount(0);
  await expect(page.locator('#dashFlash')).toContainText('Memorie è nel «+»: le app della home sono piene');
  await scatta(page, 'griglia-piena-avviso');
  await page.locator('#altroPiu').click();
  await expect(page.locator('#altroFuori .dash-altro-app[data-id="cronologia"]')).toHaveCount(1);
  await page.locator('#altroPiu').click();
  expect((await salvate(app)).map((v) => v.url)).toContain(url);

  // Un indirizzo da un'altra finestra lasciato sui Download: stesso posto sotto il puntatore, stesso avviso.
  const download = Number(await cellaDi('scaricamenti').getAttribute('data-cella'));
  const daFuori = testServer.html('<title>Da fuori</title><p>x</p>');
  await page.evaluate(({ u, n }) => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', u);
    const cella = document.querySelector(`#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="${n}"]`);
    const r = cella.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    cella.dispatchEvent(new DragEvent('dragover', o));
    cella.dispatchEvent(new DragEvent('drop', o));
  }, { u: daFuori, n: download });
  const nuovo = page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][title$="${daFuori}"]`);
  await expect.poll(() => nuovo.evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella)), { timeout: 8000 }).toBe(download);
  await expect(cellaDi('scaricamenti')).toHaveCount(0);
  await expect(page.locator('#dashFlash')).toContainText('Download è nel «+»');
});

const PIENI = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' }));
const cellaApp = (page, id) => page.locator(`${GRIGLIA} > .dash-altro-cella:has(> [data-id="${id}"])`);
// Col mouse, dentro la home: presa in `presa` (dall'angolo in alto a sinistra, di serie il centro) e lasciata al centro di `a`.
async function trascinaInHome(page, da, a, presa) {
  await da.scrollIntoViewIfNeeded();
  const s = await da.boundingBox();
  const t = await a.boundingBox();
  const x0 = s.x + (presa ? presa.x : s.width / 2);
  const y0 = s.y + (presa ? presa.y : s.height / 2);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((t.x + t.width / 2) - x0) * i / 8, y0 + ((t.y + t.height / 2) - y0) * i / 8);
  await page.mouse.up();
}

// #2887.1 — dentro la home, a griglia piena, un'app presa dal «+» o una carta di destra lasciate sopra un'app ne prendono il
// posto: quell'app va nel «+», e l'avviso lo dice.
test('#2887.1 a griglia piena un sito preso dal «+» lasciato su Memorie e l\'Editor lasciato su Cerca: l\'avviso nomina l\'app finita nel «+»', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await conCollegamenti(app, PIENI);
  await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
  const memorie = Number(await cellaApp(page, 'cronologia').getAttribute('data-cella'));
  await page.locator('#altroPiu').click();
  const dalPiu = page.locator('#altroFuori .dash-altro-app[aria-label="Pieno 19"]');
  await expect(dalPiu).toBeVisible();
  await trascinaInHome(page, dalPiu, cellaApp(page, 'cronologia'));
  await expect.poll(() => postoDi(page, 'Pieno 19'), { timeout: 8000 }).toBe(memorie);
  await expect(cellaApp(page, 'cronologia')).toHaveCount(0);
  await expect(page.locator('#dashFlash')).toContainText('Memorie è nel «+»: le app della home sono piene');
  await scatta(page, 'griglia-piena-dal-piu');
  if (await page.locator('#altroFuori').isVisible()) await page.locator('#altroPiu').click();

  const cerca = Number(await cellaApp(page, 'cerca').getAttribute('data-cella'));
  await trascinaInHome(page, page.locator('#tieni .dash-carta[data-chiave="editor"]'), cellaApp(page, 'cerca'), { x: 40, y: 12 });
  await expect.poll(async () => Number(await cellaApp(page, 'editor').getAttribute('data-cella')), { timeout: 8000 }).toBe(cerca);
  await expect(cellaApp(page, 'cerca')).toHaveCount(0);
  await expect(page.locator('#dashFlash')).toContainText('Cerca nel filo è nel «+»: le app della home sono piene');
});

// #2887.1 — a parole, a griglia piena: un sito del «+» messo al posto di un'app la manda nel «+». La riga della chat lo dice
// con la frase dell'avviso, e Filo legge il nome per dirlo nella risposta.
const ultimoEsito = async (app) => {
  const c = await chiamateAlModello(app);
  const t = [...(c[c.length - 1] || [])].reverse().find((m) => m.role === 'tool');
  return String(t && t.content);
};
async function aParoleNelPiu(app, nome, chiamata, spinta, titolo) {
    const page = await conCollegamenti(app, PIENI);
    await expect(page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`)).toHaveCount(0, { timeout: 10_000 });
    await modelloFinto(app, [{ toolCalls: [{ id: 'c1', ...chiamata }] }, { text: 'Fatto.' }]);
    try {
      await page.locator('#input').fill('metti il sito al posto di quell\'app');
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toHaveCount(1, { timeout: 15_000 });
      await expect.poll(async () => (await app.evaluate(async () => (await chrome.storage.local.get('filo_carte_home')).filo_carte_home)).riposti).toContain(spinta);
      await expect(cellaApp(page, spinta)).toHaveCount(0);
      const esito = await ultimoEsito(app);
      expect(esito).toContain('è nel «+»: le app della home sono piene');
      expect(esito).toContain(titolo);
      // Aperto il blocco del turno, la riga dell'azione lo dice con la frase dell'avviso della home.
      await page.locator('.dash-activity-head').last().click();
      const riga = page.locator('#bubbles').getByRole('button', { name: `· ${titolo} è nel «+»: le app della home sono piene` });
      await expect(riga).toBeVisible();
      // Il blocco si apre con un'animazione: la foto aspetta la riga ferma.
      await riga.hover();
      await scatta(page, `chat-nel-piu-${nome}`);
    } finally { await ripristina(app); }
}
test('#2887.1 a parole (CARTA_HOME) a griglia piena: Cerca nel filo mandato nel «+» lo dicono la riga della chat e Filo', async ({ app }) => {
  test.setTimeout(90_000);
  await aParoleNelPiu(app, 'CARTA_HOME', { name: 'CARTA_HOME', arguments: JSON.stringify({ operazione: 'sposta', carta: 'Pieno 18', posto: 1 }) }, 'cerca', 'Cerca nel filo');
});
test('#2887.1 a parole (BARRA_SITI) a griglia piena: Memorie mandata nel «+» la dicono la riga della chat e Filo', async ({ app }) => {
  test.setTimeout(90_000);
  await aParoleNelPiu(app, 'BARRA_SITI', { name: 'BARRA_SITI', arguments: JSON.stringify({ operazione: 'sposta', voce: 'Pieno 19', prima_di: 'Memorie' }) }, 'cronologia', 'Memorie');
});

// #2711.2 — un backup importato con la home aperta: i suoi siti sono subito fra le app, senza ricaricare.
test('#2711.2 importo un backup con dei siti e la home aperta li mostra subito fra le app', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await expect(collegamenti(page)).toHaveCount(0);
  const zip = path.join(cartellaTemporanea('filo-imp-siti-'), 'siti.zip');
  fs.writeFileSync(zip, buildExportZip({ filo_barra_siti: [{ id: 'wiki', tipo: 'sito', url: 'https://it.wikipedia.org/', nome: 'Wikipedia', icona: '' }] }));
  const sicurezza = await openTab('filo://security/security.html');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
  await sicurezza.locator('#sec-import-btn').scrollIntoViewIfNeeded();
  await sicurezza.locator('#sec-import-btn').click();
  await expect.poll(() => confirmText(sicurezza), { timeout: 15_000 }).toContain('siti.zip');
  await clickConfirm(sicurezza, 'ok');
  await expect(collegamento(page, 'Wikipedia')).toHaveCount(1, { timeout: 10_000 });
  expect(await app.evaluate(async () => globalThis.SN_CARTE_HOME.vista((await chrome.storage.local.get('filo_carte_home')).filo_carte_home))).toContain('sito:wiki');
});

// Un file vero del disco, lasciato sulla griglia come lo lascia il desktop: il File arriva da un campo di scelta (lo
// stesso oggetto col suo percorso che dà il sistema), il rilascio passa dal gestore della pagina.
async function lasciaFileSullaGriglia(page, percorso) {
  await page.evaluate(() => {
    const i = Object.assign(document.createElement('input'), { type: 'file', id: '__fileDelDesktop' });
    i.style.display = 'none';
    document.body.appendChild(i);
  });
  await page.setInputFiles('#__fileDelDesktop', percorso);
  await page.evaluate(() => {
    const campo = document.getElementById('__fileDelDesktop');
    const dt = new DataTransfer();
    dt.items.add(campo.files[0]);
    campo.remove();
    const cella = document.querySelector('#altro .dash-altro-griglia.vista > .dash-altro-cella.vuota');
    const r = cella.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    cella.dispatchEvent(new DragEvent('dragover', o));
    cella.dispatchEvent(new DragEvent('drop', o));
  });
}
// Un collegamento trascinato da un'altra finestra (un altro browser, un documento): arriva come text/uri-list.
const lasciaCollegamento = (page, url) => page.evaluate((u) => {
  const dt = new DataTransfer();
  dt.setData('text/uri-list', `# commento\n${u}`);
  const cella = document.querySelector('#altro .dash-altro-griglia.vista > .dash-altro-cella.vuota');
  const r = cella.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  cella.dispatchEvent(new DragEvent('dragover', o));
  cella.dispatchEvent(new DragEvent('drop', o));
  return Number(cella.dataset.cella);
}, url);

test('#1657 un programma del computer lasciato sulla griglia dal desktop parte al clic', async ({ app }) => {
  test.skip(process.platform === 'win32', 'il programma di prova è uno script di shell: Windows e Mac li provano gli unit');
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('barra-siti-app');
  const segno = path.join(dir, 'partito.txt');
  const gioco = path.join(dir, 'Gioco');
  fs.writeFileSync(gioco, `#!/bin/sh\necho ok > "${segno}"\n`);
  fs.chmodSync(gioco, 0o755);
  const page = await home(app);
  await lasciaFileSullaGriglia(page, gioco);
  await expect.poll(async () => (await salvate(app)).map((v) => v.percorso)).toEqual([gioco]);
  const voce = page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento="app"]`);
  await expect(voce).toHaveAttribute('aria-label', 'Gioco');
  await voce.click();
  await expect.poll(() => fs.existsSync(segno), { timeout: 10_000 }).toBe(true);
  // Un percorso mandato al posto dell'id non parte.
  const no = await page.evaluate((percorso) => new Promise((ok) => chrome.runtime.sendMessage(
    { type: window.SN_MSG.MSG.BARRA_SITI_AVVIA, id: percorso }, ok)), gioco);
  expect(no.ok).toBe(false);
  // Un file che non è un programma resta fuori, e lo dice.
  const nota = path.join(dir, 'nota.txt');
  fs.writeFileSync(nota, 'ciao');
  await lasciaFileSullaGriglia(page, nota);
  await expect(page.locator('#dashFlash')).toContainText('programma');
  expect((await salvate(app)).length).toBe(1);
});

test('#1803.1 un collegamento lasciato da un\'altra finestra in un posto vuoto diventa un\'app proprio lì', async ({ app, testServer }) => {
  test.setTimeout(45_000);
  const page = await home(app);
  const url = testServer.html('<title>Da fuori</title><p>x</p>');
  const qui = await lasciaCollegamento(page, url);
  const voce = page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][title$="${url}"]`);
  await expect(voce).toHaveCount(1);
  await expect.poll(() => voce.evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella))).toBe(qui);
  expect((await salvate(app)).map((v) => v.url)).toEqual([url]);
});

test('#1803.1 la Cronologia trascinata sulla griglia entra; di nuovo, l\'app si illumina e lo dice; una scheda che non è un sito resta fuori e lo dice', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await openTab('filo://history/history.html');
  const cron = (await schede(shell)).find((t) => String(t.url).startsWith('filo://history'));
  const casa = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await attiva(shell, casa.id);
  const page = await home(app);

  await lasciaSullaGriglia(app, shell, page, cron.id);
  const voce = page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento="sito"]`);
  await expect(voce).toHaveCount(1, { timeout: 5000 });
  await expect(voce).toHaveAttribute('aria-label', /Cronologia/);
  // La stessa icona della sua scheda (#4472).
  const inBarra = await shell.evaluate((id) => getComputedStyle(document.querySelector(`.tab[data-id="${id}"] .favicon`)).backgroundImage, cron.id);
  const disegno = (s) => Buffer.from(String(s).split('base64,')[1].replace(/"\)$/, ''), 'base64').toString().replace(/color="[^"]*"/, '');
  expect(disegno(await voce.locator('img').getAttribute('src'))).toBe(disegno(inBarra));
  expect((await salvate(app)).map((v) => v.url)).toEqual(['filo://history/history.html']);

  // Di nuovo la stessa: nessuna app in più, quella che c'è si fa vedere e l'avviso lo dice.
  await lasciaSullaGriglia(app, shell, page, cron.id);
  await expect(page.locator('#dashFlash')).toContainText('è già fra le app');
  await expect(voce).toHaveClass(/dash-trovato/);
  await scatta(page, 'gia-fra-le-app');
  await expect(voce).toHaveCount(1);

  // Il clic porta alla Cronologia (una sola scheda per pagina di Filo: torna davanti quella aperta).
  const davanti = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x.isDestroyed() && !x._filoIncognito);
    return w._filoTabs.activeId;
  });
  await voce.click();
  await expect.poll(davanti, { timeout: 8000 }).toBe(cron.id);

  // Una scheda che non è né un sito né una pagina di Filo (qui una vuota, come la consegna il main): resta fuori e lo dice.
  await attiva(shell, casa.id);
  const p = await home(app);
  await p.evaluate(() => {
    const r = document.getElementById('altro').getBoundingClientRect();
    window.SN_SCHEDA_TRASCINATA.ricevi({ fase: 'lascia', x: r.left + 24, y: r.top + 24, scheda: { id: 'x', titolo: 'Vuota', url: 'about:blank', icona: '' } });
  });
  await expect(p.locator('#dashFlash')).toContainText('«about:blank» non è l\'indirizzo di un sito');
  expect((await salvate(app)).length).toBe(1);
});

test('#1803.1 un server locale scritto in «Aggiungi sito…» si apre in http, come dalla navigazione', async ({ app, shell, testServer }) => {
  test.setTimeout(45_000);
  const page = await home(app);
  const url = testServer.html('<title>Server di sviluppo</title><p>in locale</p>');
  const scritto = url.replace(/^http:\/\//, '');
  await page.locator('#altroPiu').click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito…');
  await page.locator('.dash-collegamento-campo input').fill(scritto);
  await page.keyboard.press('Enter');
  const voce = collegamento(page, '127.0.0.1');
  await expect(voce).toBeVisible();
  expect((await salvate(app)).map((v) => v.url)).toEqual([url]);
  const aperte = async () => (await schede(shell)).filter((t) => t.url === url).length;
  await voce.click();
  await expect.poll(aperte, { timeout: 8000 }).toBe(1);
});

// Il sito scritto in un altro modo è lo stesso: la scheda trascinata, «Aggiungi sito…» e la chat lo trovano già lì.
test('#1803.3 youtube.com messo a parole, poi la scheda di www.youtube.com, «http://www.youtube.com» e «http://youtube.com»: resta un\'app sola', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const turni = [
    ['metti youtube.com fra le app', { operazione: 'metti', elemento: 'youtube.com', nome: 'YouTube' }, 'Messo fra le app della home · YouTube'],
    ['metti www.youtube.com', { operazione: 'metti', elemento: 'www.youtube.com' }, 'È già fra le app della home · YouTube'],
    ['metti http://youtube.com', { operazione: 'metti', elemento: 'http://youtube.com' }, 'È già fra le app della home · YouTube'],
  ];
  await modelloFinto(app, turni.flatMap(([, args], i) => [
    { toolCalls: [{ id: `w${i}`, name: 'BARRA_SITI', arguments: JSON.stringify(args) }] },
    { text: `Risposta ${i}.` },
  ]));
  try {
    for (const [i, [chiesto, , riga]] of turni.entries()) {
      await page.locator('#input').fill(chiesto);
      await page.locator('#sendBtn').click();
      await expect(page.locator('.dash-bubble-filo', { hasText: `Risposta ${i}.` })).toHaveCount(1, { timeout: 15_000 });
      await expect(page.locator('#bubbles')).toContainText(riga);
      if (i === 0) {
        // La scheda di YouTube gira su www: lasciata sulla griglia, l'app che c'è si fa vedere e l'avviso lo dice.
        await page.evaluate(() => {
          const r = document.getElementById('altro').getBoundingClientRect();
          window.SN_SCHEDA_TRASCINATA.ricevi({ fase: 'lascia', x: r.left + 24, y: r.top + 24, scheda: { id: 'yt', titolo: 'YouTube', url: 'https://www.youtube.com/', icona: '' } });
        });
        await expect(page.locator('#dashFlash')).toContainText('è già fra le app');
        await expect(collegamento(page, 'YouTube')).toHaveClass(/dash-trovato/);
        await scatta(page, 'stesso-sito-con-www');
        await page.locator('#altroPiu').click({ button: 'right' });
        await menuDi(page).scegli('Aggiungi sito…');
        await page.locator('.dash-collegamento-campo input').fill('http://www.youtube.com');
        await page.keyboard.press('Enter');
        await expect(page.locator('#dashFlash')).toContainText('è già fra le app');
      }
    }
  } finally { await ripristina(app); }
  expect((await salvate(app)).map((v) => v.url)).toEqual(['https://youtube.com/']);
  await expect(collegamenti(page)).toHaveCount(1);
});
