// #866 — il filo: chat della home e pagine visitate in una linea del tempo sua, su disco appena esistono, senza
// tetti, cancellabili davvero, esportabili, e mai su disco dall'incognito. Ogni prova guarda il FILE, non solo l'app.
// Senza il filo ogni prova è rossa: le chat stavano in storage.json e le pagine visitate non si registravano.

import { test, expect, chiudiApp, argomentiScala, aspettaFinestra } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { campoRicerca } from './helpers/tastiHome.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { buildExportZip } = createRequire(import.meta.url)('../src/main/services/exportData.js');
const fileFilo = (userData) => join(userData, 'filo', 'eventi.jsonl');
const leggiFilo = (userData) => (existsSync(fileFilo(userData)) ? readFileSync(fileFilo(userData), 'utf8') : '');
const eventi = (userData) => leggiFilo(userData).split('\n').filter(Boolean).map((r) => JSON.parse(r));

async function avvia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return { app, shell };
}

async function paginaInterna(app, shell, url) {
  const host = new URL(url).hostname;
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  const page = await aspettaFinestra(app, (w) => new URL(w.url()).hostname === host, `nessuna finestra su ${host}`);
  await page.waitForLoadState('domcontentloaded');
  return page;
}

async function configura(app, { rispostaCheNonArriva = false } = {}) {
  await app.evaluate(async (_e, { rispostaCheNonArriva }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Chat di prova' }) };
      if (rispostaCheNonArriva && joined.includes('RESTA-APPESA')) await new Promise(() => {});
      return { ...base, text: JSON.stringify({ text: 'Risposta di Filo.', actions: [] }) };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  }, { rispostaCheNonArriva });
}

const turno = (app, chatId, userMessage) => app.evaluate(
  (_e, a) => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: a.userMessage, threadHistory: [], chatId: a.chatId }),
  { chatId, userMessage },
);

const LUNGO = ('La coscienza nasce dal cervello o lo attraversa? ').repeat(500).slice(0, 20_000);
const IERI = new Date(Date.now() - 26 * 3600e3).toISOString();
const CHAT_VECCHIE = [
  {
    id: 'chat-coscienza', startedAt: IERI, updatedAt: IERI, closedAt: IERI,
    title: 'La coscienza è emergente?', kind: 'conversazione', onboarding: false, triagedCount: 3,
    messages: [
      { role: 'user', text: 'Secondo te la coscienza è emergente?', ts: IERI },
      { role: 'filo', text: 'È una delle domande più aperte: provo a dirti le due strade.', ts: IERI },
      { role: 'user', text: LUNGO, ts: IERI },
    ],
  },
  {
    id: 'chat-sveglia', startedAt: IERI, updatedAt: IERI, closedAt: IERI,
    title: 'Sveglia alle sette', kind: 'comando', onboarding: false, triagedCount: 2,
    messages: [{ role: 'user', text: 'Metti una sveglia alle 7', ts: IERI }, { role: 'filo', text: 'Fatto.', ts: IERI }],
  },
];

test('dopo l’aggiornamento le chat di prima sono nel filo della home e Filo le ritrova, coi messaggi interi', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-866-mig-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ filo_chats: CHAT_VECCHIE }), 'utf8');
  const { app, shell } = await avvia(userData);
  try {
    const page = await paginaInterna(app, shell, 'filo://quaderno/quaderno.html');
    const elenco = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_chats_list' }));
    expect(elenco.chats.map((c) => [c.id, c.messageCount])).toEqual([['chat-coscienza', 3], ['chat-sveglia', 2]]);
    const casa = await paginaInterna(app, shell, 'filo://newtab/');
    await (await campoRicerca(casa)).fill('coscienza emergente');
    await expect(casa.locator('.dash-cerca-msg', { hasText: 'Secondo te la coscienza è emergente?' })).toBeVisible({ timeout: 10_000 });

    const riaperta = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_chat_get', id: 'chat-coscienza' }));
    expect(riaperta.chat.messages[2].text).toBe(LUNGO);

    const trovata = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CERCA_CHAT', query: 'riprendi la discussione di ieri sulla coscienza' }));
    expect(trovata.output.results.map((r) => r.id)).toContain('chat-coscienza');
    const letta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CERCA_CHAT', id: 'chat-coscienza' }));
    expect(letta.output.found).toBe(true);
    expect(letta.output.transcript).toContain('Secondo te la coscienza è emergente?');

    await app.evaluate(() => globalThis.__filoStorage.whenSettled());
    const storage = JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8'));
    expect(storage.filo_chats, 'le chat sono rimaste anche in storage.json').toBeUndefined();
    const msg = eventi(userData).filter((e) => e.tipo === 'messaggio');
    expect(msg.length).toBe(5);
    expect(msg.find((e) => e.msg.text === LUNGO)).toBeTruthy();
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un messaggio è su disco appena esiste, e chiudere l’app di colpo a metà turno non lo perde', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-866-crash-');
  let { app } = await avvia(userData);
  try {
    await configura(app, { rispostaCheNonArriva: true });
    await turno(app, 'chat-crash', 'Prima domanda, con risposta');
    expect(eventi(userData).filter((e) => e.chat === 'chat-crash').map((e) => e.msg.text))
      .toEqual(['Prima domanda, con risposta', 'Risposta di Filo.']);

    app.evaluate(() => { globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'Seconda domanda RESTA-APPESA', threadHistory: [], chatId: 'chat-crash' }); }).catch(() => {});
    await expect.poll(() => leggiFilo(userData).includes('Seconda domanda RESTA-APPESA'), { timeout: 10_000 }).toBe(true);
    process.kill(app.process().pid, 'SIGKILL');
    await chiudiApp(app);

    ({ app } = await avvia(userData));
    const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.get('chat-crash'));
    expect(chat.messages.map((m) => m.text)).toEqual(['Prima domanda, con risposta', 'Risposta di Filo.', 'Seconda domanda RESTA-APPESA']);
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

test('tre pagine aperte lasciano tre eventi col titolo; dall’incognito niente arriva sul file', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const pagina = (titolo) => testServer.html(`<!doctype html><title>${titolo}</title><p>${titolo}</p>`);
  const urls = [pagina('Prima pagina'), pagina('Seconda pagina'), pagina('Terza pagina')];
  for (const u of urls) await openTab(u);
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && urls.includes(e.url));
  await expect.poll(() => visite().length, { timeout: 20_000 }).toBe(3);
  expect(visite().map((e) => e.titolo).sort()).toEqual(['Prima pagina', 'Seconda pagina', 'Terza pagina']);
  for (const e of visite()) {
    expect(e.autore).toBe('utente');
    expect(e.dispositivo).toBeTruthy();
    expect(e.scheda).not.toBeNull();
  }

  const prima = leggiFilo(userData);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)),
    { timeout: 10_000 }).toBe(true);
  const segreta = pagina('Pagina in incognito');
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u), segreta);
  // La pagina è passata dal registro (nel filo in memoria dell'incognito), e il file non l'ha vista.
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine(null, { incognito: true })).map((p) => p.titolo)),
    { timeout: 20_000 }).toContain('Pagina in incognito');
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(leggiFilo(userData)).toBe(prima);
  expect(leggiFilo(userData)).not.toContain('Pagina in incognito');
});

test('con 50.000 eventi nel filo un messaggio di 20.000 caratteri si salva intero e senza rallentare', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-866-50k-');
  mkdirSync(join(userData, 'filo'), { recursive: true });
  const righe = [];
  const t0 = Date.now() - 40 * 24 * 3600e3;
  for (let i = 0; i < 50_000; i++) {
    const base = { v: 1, id: `seme-${i}`, ts: new Date(t0 + i * 60e3).toISOString(), dispositivo: 'telefono' };
    righe.push(JSON.stringify(i % 2
      ? { ...base, autore: 'utente', tipo: 'navigazione', url: `https://esempio.test/${i}`, titolo: `Pagina ${i}` }
      : { ...base, autore: i % 4 ? 'filo' : 'utente', tipo: 'messaggio', chat: `vecchia-${Math.floor(i / 40)}`, msg: { role: i % 4 ? 'filo' : 'user', text: `messaggio ${i}` } }));
  }
  writeFileSync(fileFilo(userData), righe.join('\n') + '\n', 'utf8');
  const { app } = await avvia(userData);
  try {
    await configura(app);
    const misure = await app.evaluate(async (_e, lungo) => {
      const F = globalThis.SN_FILO_CHATS;
      await F.list();
      const tempi = [];
      for (let i = 0; i < 7; i++) {
        const t = performance.now();
        await F.append('misura', { role: 'user', text: `domanda ${i}` });
        tempi.push(performance.now() - t);
      }
      await globalThis.SN_HANDLE_FILO_CHAT({ userMessage: lungo, threadHistory: [], chatId: 'chat-lunga' });
      return { mediana: tempi.sort((a, b) => a - b)[3], chats: (await F.list()).length, pagine: (await globalThis.SN_IL_FILO.pagine()).length };
    }, LUNGO);
    expect(misure.pagine).toBe(25_000);
    expect(misure.chats).toBe(1252);
    expect(misure.mediana, `un messaggio con 50.000 eventi ci mette ${misure.mediana.toFixed(1)} ms`).toBeLessThan(150);
    const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.get('chat-lunga'));
    expect(chat.messages[0].text).toBe(LUNGO);
    expect(eventi(userData).find((e) => e.chat === 'chat-lunga' && e.msg.role === 'user').msg.text.length).toBe(20_000);
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

test('togliere una chat dal filo (tasto destro su una sua bolla) la toglie dal file; «cancella le pagine dell’ultima ora» toglie quelle e nessun’altra', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await configura(app);
  await turno(app, 'chat-da-tenere', 'Parliamo di Epicuro');
  await turno(app, 'chat-da-cancellare', 'Parliamo del Barocco ZXQ');
  await app.evaluate(async () => { await globalThis.SN_CLOSE_FILO_CHAT('chat-da-tenere'); await globalThis.SN_CLOSE_FILO_CHAT('chat-da-cancellare'); });
  await app.evaluate(() => globalThis.SN_IL_FILO.registraVisita({
    url: 'https://vecchia.test/', titolo: 'Pagina di tre ore fa', ts: new Date(Date.now() - 3 * 3600e3).toISOString(),
  }));
  const recente = testServer.html('<!doctype html><title>Pagina di adesso</title>');
  await openTab(recente);
  await expect.poll(() => leggiFilo(userData).includes('Pagina di adesso'), { timeout: 20_000 }).toBe(true);

  const page = await openTab('filo://newtab/');
  const bolla = page.locator('.dash-bubble[data-chat="chat-da-cancellare"]', { hasText: 'Barocco ZXQ' });
  await expect(bolla).toBeVisible({ timeout: 10_000 });
  await bolla.evaluate((el) => {
    const v = (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).find((x) => x.label === 'Cancella la conversazione per sempre');
    v.onClick();
  });
  await expect.poll(() => page.evaluate(() => window.SN_CONFIRM_UI._test.state()?.title || null)).toBe('Cancellare la conversazione per sempre?');
  await page.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'));
  await expect(page.locator('.dash-bubble', { hasText: 'Barocco ZXQ' })).toHaveCount(0);
  await expect.poll(() => leggiFilo(userData).includes('Barocco ZXQ'), { timeout: 10_000 }).toBe(false);
  expect(leggiFilo(userData)).toContain('Parliamo di Epicuro');

  const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'ultima_ora' }, { richiesta: 'cancella le pagine dell\'ultima ora' }));
  expect(chiesta.needsConfirm).toBe(3); // cancellare per sempre: la parola (#1312)
  expect(chiesta.describe).toContain('la pagina visitata dell’ultima ora');
  const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'ultima_ora' }, { confirmed: true, richiesta: 'cancella le pagine dell\'ultima ora' }));
  expect(fatta.output.cancellate).toBe(1);
  const testo = leggiFilo(userData);
  expect(testo).not.toContain('Pagina di adesso');
  expect(testo).toContain('Pagina di tre ore fa');
  expect(testo).toContain('Parliamo di Epicuro');
});

test('dalla pagina Sicurezza «Cancella oggi» dice quante pagine sono e le toglie dal file', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await app.evaluate(() => globalThis.SN_IL_FILO.registraVisita({
    url: 'https://ieri.test/', titolo: 'Pagina di ieri', ts: new Date(Date.now() - 30 * 3600e3).toISOString(),
  }));
  await openTab(testServer.html('<!doctype html><title>Oggi uno</title>'));
  await openTab(testServer.html('<!doctype html><title>Oggi due</title>'));
  await expect.poll(() => ['Oggi uno', 'Oggi due'].every((t) => leggiFilo(userData).includes(t)), { timeout: 20_000 }).toBe(true);

  const page = await openTab('filo://security/security.html');
  await expect(page.locator('#sec-visite-oggi')).toHaveText('Cancella oggi');
  await page.screenshot({ path: 'tests/.shots/filo-866-sicurezza.png', fullPage: true }).catch(() => {});
  await page.locator('#sec-visite-oggi').click();
  await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('le 2 pagine visitate di oggi');
  await clickConfirm(page, 'ok');
  await expect(page.locator('#sec-visite-hint')).toHaveText('Cancellate 2 pagine visitate');
  const testo = leggiFilo(userData);
  expect(testo).not.toContain('Oggi uno');
  expect(testo).not.toContain('Oggi due');
  expect(testo).toContain('Pagina di ieri');

  await page.locator('#sec-visite-ora').click();
  await expect(page.locator('#sec-visite-hint')).toHaveText('Nessuna pagina da cancellare');
});

test('Esporta e Importa dati su un profilo vuoto riportano il filo intero', async () => {
  test.setTimeout(120_000);
  const sorgente = cartellaTemporanea('filo-866-esp-');
  const destinazione = cartellaTemporanea('filo-866-imp-');
  const zip = join(sorgente, 'backup.zip');
  let { app, shell } = await avvia(sorgente);
  let prima;
  try {
    await configura(app);
    await turno(app, 'chat-esportata', 'Una chat da portare altrove');
    await app.evaluate(() => globalThis.SN_IL_FILO.registraVisita({ url: 'https://esportata.test/', titolo: 'Pagina esportata' }));
    prima = await app.evaluate(async () => ({ chats: await globalThis.SN_FILO_CHATS.list(), pagine: await globalThis.SN_IL_FILO.pagine() }));
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, zip);
    const page = await paginaInterna(app, shell, 'filo://security/security.html');
    await page.locator('#sec-export-btn').click();
    await expect.poll(() => existsSync(zip), { timeout: 15_000 }).toBe(true);
  } finally {
    await chiudiApp(app);
  }

  ({ app, shell } = await avvia(destinazione));
  try {
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
    const page = await paginaInterna(app, shell, 'filo://security/security.html');
    await page.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('1 chat con Filo e 1 pagina visitata');
    await clickConfirm(page, 'ok');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).length), { timeout: 15_000 }).toBe(1);
    const dopo = await app.evaluate(async () => ({ chats: await globalThis.SN_FILO_CHATS.list(), pagine: await globalThis.SN_IL_FILO.pagine() }));
    expect(dopo.chats).toEqual(prima.chats);
    expect(dopo.pagine).toEqual(prima.pagine);
    expect(leggiFilo(destinazione)).toContain('Una chat da portare altrove');
  } finally {
    await chiudiApp(app);
    rmSync(sorgente, { recursive: true, force: true });
    rmSync(destinazione, { recursive: true, force: true });
  }
});

test('un export di prima del filo, con le chat in data.json, si importa e le chat entrano nel filo', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-866-vecchio-');
  const zip = join(userData, 'vecchio.zip');
  writeFileSync(zip, buildExportZip({ filo_chats: CHAT_VECCHIE, filo_memory: { PROFILO: 'Ada' } }));
  const { app, shell } = await avvia(userData);
  try {
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
    const page = await paginaInterna(app, shell, 'filo://security/security.html');
    await page.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('1 sezione di dati e nessuna immagine, più 2 chat con Filo');
    await clickConfirm(page, 'ok');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).map((c) => c.messages.length)), { timeout: 15_000 })
      .toEqual([3, 2]);
    await app.evaluate(() => globalThis.__filoStorage.whenSettled());
    expect(JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8')).filo_chats).toBeUndefined();
    expect(leggiFilo(userData)).toContain('Secondo te la coscienza è emergente?');
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un sito non conta né cancella le pagine visitate, nemmeno chiedendolo come azione', async ({ app, openTab, testServer }) => {
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Sito curioso</title><h1>ciao</h1>');
  await expect.poll(() => leggiFilo(userData).includes('Sito curioso'), { timeout: 20_000 }).toBe(true);
  const host = new URL(sito.url()).host + '/';
  const chiedi = (m) => app.evaluate(async ({ webContents }, { host, m }) => {
    const wc = webContents.getAllWebContents().filter((w) => !w.isDestroyed() && String(w.getURL()).includes(host)).pop();
    return wc.executeJavaScriptInIsolatedWorld(999, [{ code: `chrome.runtime.sendMessage(${JSON.stringify(m)})` }]);
  }, { host, m });
  expect((await chiedi({ type: 'filo_pagine_conta', periodo: 'tutto' }))?.error).toBe('forbidden');
  expect((await chiedi({ type: 'filo_pagine_cancella', periodo: 'tutto' }))?.error).toBe('forbidden');
  const azione = await chiedi({ type: 'filo_run_action', action: { type: 'CANCELLA_PAGINE', periodo: 'tutto' } });
  expect(azione?.executed).not.toBe(true);
  const conferma = await chiedi({ type: 'filo_confirm_action', action: { type: 'CANCELLA_PAGINE', periodo: 'tutto' } });
  expect(conferma?.executed).not.toBe(true);
  expect(leggiFilo(userData)).toContain('Sito curioso');
});

test('riaprire Filo con le schede di prima non scrive una visita nuova per ognuna', async () => {
  test.setTimeout(120_000);
  const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><title>Pagina ${req.url}</title><p>x</p>`); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const urls = [`${base}/uno`, `${base}/due`];
  const userData = cartellaTemporanea('filo-866-ripristino-');
  let { app, shell } = await avvia(userData);
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && urls.includes(e.url)).length;
  try {
    for (const u of urls) await shell.evaluate((x) => window.filoShell.tabs.open(x), u);
    await expect.poll(visite, { timeout: 20_000 }).toBe(2);
    await new Promise((r) => setTimeout(r, 2500));
    await chiudiApp(app, { tetto: 15_000 });
    ({ app, shell } = await avvia(userData));
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .flatMap((w) => (w._filoTabs?.tabs || []).map((t) => t.view.webContents.getURL()))), { timeout: 20_000 })
      .toEqual(expect.arrayContaining(urls));
    // Dalla scheda ripristinata l'utente va altrove: questa sì che è una visita.
    await app.evaluate(({ BrowserWindow }, u) => {
      const t = BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || []).find((x) => x.view.webContents.getURL() === u);
      t.view.webContents.loadURL(u.replace('/uno', '/tre'));
    }, urls[0]);
    await expect.poll(() => eventi(userData).some((e) => e.tipo === 'navigazione' && e.url === `${base}/tre`), { timeout: 20_000 }).toBe(true);
    await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
    expect(visite(), 'il riavvio ha scritto una visita per ogni scheda ripristinata').toBe(2);
  } finally {
    await chiudiApp(app);
    server.close();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('la chat della home in una finestra incognito resta fuori dal file, anche a scheda chiusa', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await configura(app);
  await shell.evaluate(() => window.filoShell.openIncognito());
  // La home dell'incognito si riconosce dal main: le si mette un segno e la si cerca fra le pagine.
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    const t = w && w._filoTabs.tabs.find((tt) => tt.view.webContents.getURL().startsWith('filo://newtab'));
    if (!t) return false;
    try { await t.view.webContents.executeJavaScript('window.__homeIncognito = 1'); return true; } catch (_) { return false; }
  }), { timeout: 20_000 }).toBe(true);
  let home = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate(() => window.__homeIncognito === 1)) { home = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  await home.locator('#input').fill('Messaggio SEGRETO-INCOG-42');
  await home.locator('#sendBtn').click();
  const inMemoria = (t) => app.evaluate(async (_e, t) => (await globalThis.SN_IL_FILO.chats({ incognito: true }))
    .some((c) => c.messages.some((m) => m.text.includes(t))), t);
  await expect.poll(() => inMemoria('SEGRETO-INCOG-42'), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => inMemoria('Risposta di Filo'), { timeout: 20_000 }).toBe(true);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(leggiFilo(userData)).not.toContain('SEGRETO-INCOG-42');

  await turno(app, 'chat-normale-77', 'Messaggio NORMALE-77');
  await expect.poll(() => leggiFilo(userData).includes('NORMALE-77'), { timeout: 10_000 }).toBe(true);

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito).close());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito)), { timeout: 10_000 }).toBe(false);
  await new Promise((r) => setTimeout(r, 1500));
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(leggiFilo(userData)).not.toContain('SEGRETO-INCOG-42');
  expect(await app.evaluate(async () => (await globalThis.SN_IL_FILO.chats({ incognito: true })).length)).toBe(0);
});

test('«cancella le pagine di YouTube» chiede la parola col conto di quel sito e toglie solo quelle dal file', async ({ app }) => {
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await app.evaluate(async () => {
    for (const [url, titolo] of [['https://www.youtube.com/watch?v=1', 'Video uno'], ['https://m.youtube.com/watch?v=2', 'Video due'], ['https://it.wikipedia.org/', 'Wikipedia']]) {
      await globalThis.SN_IL_FILO.registraVisita({ url, titolo });
    }
  });
  const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', sito: 'youtube.com' }, { richiesta: 'cancella le pagine di YouTube' }));
  expect(chiesta.needsConfirm).toBe(3); // cancellare per sempre: la parola (#1312)
  // Il sito sta nel suo riquadro (#592.7): la frase lo annuncia, il riquadro lo porta da solo.
  expect(chiesta.describe).toContain('le 2 pagine visitate di sempre di questo sito:');
  expect(chiesta.parti).toContainEqual({ citazione: 'youtube.com', nuda: true });
  const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', sito: 'youtube.com' }, { confirmed: true, richiesta: 'cancella le pagine di YouTube' }));
  expect(fatta.output.cancellate).toBe(2);
  const testo = leggiFilo(userData);
  expect(testo).not.toContain('Video uno');
  expect(testo).not.toContain('Video due');
  expect(testo).toContain('Wikipedia');
});

test('una pagina che riscrive il proprio indirizzo (una mappa spostata) resta una pagina visitata', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const page = await openTab(testServer.html('<!doctype html><title>Mappa</title><p>mappa</p>'
    + '<a id="altro" href="/altro-video" onclick="history.pushState(null,\'\',\'/altro-video\');document.title=\'Altro video\';return false">altro</a>'));
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione');
  await expect.poll(() => visite().length, { timeout: 20_000 }).toBe(1);
  for (let i = 0; i < 20; i++) {
    await page.evaluate((k) => history.replaceState(null, '', location.pathname + '?@41.9,12.' + k + ',15z'), i);
    await page.waitForTimeout(80);
  }
  // Una pagina nuova dentro la stessa scelta dall'utente (pushState, come un video dopo l'altro) è una visita in più.
  await page.locator('#altro').click();
  await expect.poll(() => visite().length, { timeout: 10_000 }).toBe(2);
  await page.waitForTimeout(1000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(visite().map((e) => e.titolo)).toEqual(['Mappa', 'Altro video']);
});

test('«cancella le pagine di ieri sera» e «di ieri» chiedono la parola per quel periodo e lasciano il resto', async ({ app }) => {
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await app.evaluate(async () => {
    const ieri = (h) => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(h, 0, 0, 0); return d.toISOString(); };
    await globalThis.SN_IL_FILO.registraVisita({ url: 'https://mattina.test/', titolo: 'Ieri mattina', ts: ieri(10) });
    await globalThis.SN_IL_FILO.registraVisita({ url: 'https://sera.test/', titolo: 'Ieri sera', ts: ieri(21) });
    await globalThis.SN_IL_FILO.registraVisita({ url: 'https://oggi.test/', titolo: 'Pagina di oggi' });
  });
  // Un intervallo qualsiasi passa da `da`/`a`, con l'ora locale, e il popup dice le ore.
  const da = await app.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T20:00:00`; });
  const sera = { type: 'CANCELLA_PAGINE', da, a: da.replace('T20:00:00', 'T23:59:59') };
  const chiestaSera = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { richiesta: 'cancella le pagine di ieri sera' }), sera);
  expect(chiestaSera.needsConfirm).toBe(3);
  expect(chiestaSera.describe).toMatch(/la pagina visitata dal .*20:00 al .*23:59/);
  await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { confirmed: true, richiesta: 'cancella le pagine di ieri sera' }), sera);
  expect(leggiFilo(userData)).not.toContain('Ieri sera');
  expect(leggiFilo(userData)).toContain('Ieri mattina');

  const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'ieri' }, { richiesta: 'cancella le pagine di ieri' }));
  expect(chiesta.needsConfirm).toBe(3); // cancellare per sempre: la parola (#1312)
  expect(chiesta.describe).toContain('la pagina visitata di ieri');
  const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'ieri' }, { confirmed: true, richiesta: 'cancella le pagine di ieri' }));
  expect(fatta.output.cancellate).toBe(1);
  expect(leggiFilo(userData)).not.toContain('Ieri mattina');
  expect(leggiFilo(userData)).toContain('Pagina di oggi');
});

test('una pagina che si dà il titolo dopo il caricamento, o lo cambia dopo un cambio d’indirizzo interno, porta quello vero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const titoli = () => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.titolo).sort());
  await openTab(testServer.html('<!doctype html><p>app</p><script>setTimeout(()=>{document.title="Posta in arrivo (3)"},700)</script>'));
  await openTab(testServer.html('<!doctype html><title>Caricamento…</title><p>app</p><script>setTimeout(()=>{document.title="Ordine 1234 confermato"},700)</script>'));
  await expect.poll(titoli, { timeout: 20_000 }).toEqual(['Ordine 1234 confermato', 'Posta in arrivo (3)']);

  const page = await openTab(testServer.html('<!doctype html><title>Home video</title><p>x</p><a id="video" href="/video/42">video</a><script>'
    + 'document.getElementById("video").onclick=()=>{history.pushState(null,"","/video/42");document.title="Caricamento…";'
    + 'setTimeout(()=>{document.title="Orche al tramonto - Video"},600);return false};</script>'));
  await expect.poll(async () => (await titoli()).includes('Home video'), { timeout: 20_000 }).toBe(true);
  await page.locator('#video').click();
  await expect.poll(titoli, { timeout: 20_000 }).toEqual(['Home video', 'Orche al tramonto - Video', 'Ordine 1234 confermato', 'Posta in arrivo (3)']);
  // Il titolo nuovo è una riga in coda, e riletto dal file vale quello.
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(eventi(userData).filter((e) => e.tipo === 'navigazione.titolo').map((e) => e.titolo)).toContain('Orche al tramonto - Video');
});

test('cancellata una chat dalla Cronologia, il suo testo sparisce anche dalle richieste ai modelli e dalla cache', async ({ app }) => {
  test.setTimeout(90_000);
  await configura(app);
  await turno(app, 'chat-privata', 'La mia diagnosi è arrivata oggi.\nIl medico dice PRIVATO-77, cosa ne pensi?');
  await turno(app, 'chat-da-tenere', 'Parliamo di Epicuro TIENIMI-55');
  await app.evaluate(async () => { await globalThis.SN_CLOSE_FILO_CHAT('chat-privata'); await globalThis.SN_CLOSE_FILO_CHAT('chat-da-tenere'); });
  const voci = () => app.evaluate(async () => (await globalThis.SN_HISTORY.list()).length);
  const prima = await voci();
  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_CHAT_DELETE, id: 'chat-privata' }, { url: 'filo://quaderno/quaderno.html' }));
  const dove = await app.evaluate(async () => {
    const tutto = await globalThis.chrome.storage.local.get(null);
    const cronologia = await globalThis.SN_HISTORY.list();
    const con = (ago) => cronologia.filter((it) => JSON.stringify(it).includes(ago)).length;
    return {
      privato: Object.keys(tutto).filter((k) => JSON.stringify(tutto[k]).includes('PRIVATO-77')),
      tenuto: Object.keys(tutto).filter((k) => JSON.stringify(tutto[k]).includes('TIENIMI-55')).sort(),
      privatoInCronologia: con('PRIVATO-77'),
      tenutoInCronologia: con('TIENIMI-55'),
      segnate: con('[chat cancellata]'),
      cartella: globalThis.SN_HISTORY.cartella(),
    };
  });
  expect(dove.privato).toEqual([]);
  expect(dove.privatoInCronologia).toBe(0);
  // La cronologia AI ha file suoi (#1065): il testo tolto non resta nemmeno in una riga di prima.
  const suDisco = readdirSync(dove.cartella).map((n) => readFileSync(join(dove.cartella, n), 'utf8')).join('\n');
  expect(suDisco).not.toContain('PRIVATO-77');
  // L'altra chat resta dov'era, e le richieste della chat cancellata restano coi loro costi, senza il testo.
  expect(dove.tenutoInCronologia).toBeGreaterThan(0);
  expect(suDisco).toContain('TIENIMI-55');
  // Il registro grezzo non c'è più (#868): il contesto della chat è il filo.
  expect(dove.tenuto).not.toContain('filo_raw_log');
  expect(dove.segnate).toBeGreaterThan(0);
  expect(await voci()).toBe(prima);
});

// #1525 — una pagina lasciata aperta che cambia indirizzo da sola non riempie il filo: senza un gesto i cambi restano
// una visita; un clic vero nella pagina seguito da un cambio è una pagina che l'utente ha scelto. Un giro che cade fra il
// rilascio e il clic, o fra il tasto e il collegamento, non toglie dal filo la pagina scelta (#2791): al più resta anche
// lui. I giri lì li fa la pagina a un istante noto; quello che la pagina apre alla pressione resta sul filo.
test('una pagina che cambia indirizzo in ciclo senza input lascia al più 30 visite; un clic vero seguito da un cambio ne aggiunge una', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const giro = (dove) => `history.pushState(null,"","/giro/${dove}");document.title="Giro ${dove}"`;
  const vai = (dove) => `history.pushState(null,"","/${dove}");document.title="${dove}";return false`;
  const url = testServer.html('<!doctype html><title>Giostra</title><p>giostra</p>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a>'
    + '<a id="tasto" href="/scelta-tasto" style="display:block;padding:20px">tasto</a>'
    + '<a id="premi" href="/premuta" style="display:block;padding:20px">premi</a><script>'
    + 'let i=0;window.giro=setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + 'const a=(id)=>document.getElementById(id);'
    + `a("scegli").onmousedown=()=>clearInterval(window.giro);a("scegli").onmouseup=()=>{${giro('rilascio')}};a("scegli").onclick=()=>{${vai('scelta')}};`
    + `a("tasto").onkeydown=()=>{${giro('tasto')}};a("tasto").onclick=()=>{${vai('scelta-tasto')}};`
    + `a("premi").onmousedown=()=>{${vai('premuta')}};a("premi").onclick=()=>false;`
    + '</script>');
  const origine = new URL(url).origin;
  const visite = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine));
  const page = await openTab(url);
  // Più di due finestre del gesto: centinaia di cambi d'indirizzo che nessuno ha chiesto.
  await page.waitForTimeout(11_000);
  const giri = await page.evaluate(() => Number(location.pathname.split('/').pop()) || 0);
  expect(giri).toBeGreaterThan(100);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const prima = visite().length;
  expect(prima).toBeGreaterThanOrEqual(1);
  expect(prima).toBeLessThanOrEqual(30);
  const nuove = () => visite().map((e) => new URL(e.url).pathname).slice(prima);
  const scelte = () => nuove().filter((p) => !p.startsWith('/giro/'));
  await page.locator('#scegli').click();
  await expect.poll(scelte, { timeout: 10_000 }).toEqual(['/scelta']);
  await page.locator('#tasto').focus();
  await page.keyboard.press('Enter');
  await expect.poll(scelte, { timeout: 10_000 }).toEqual(['/scelta', '/scelta-tasto']);
  await page.locator('#premi').click();
  await expect.poll(scelte, { timeout: 10_000 }).toEqual(['/scelta', '/scelta-tasto', '/premuta']);
  await page.waitForTimeout(1000);
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(scelte()).toEqual(['/scelta', '/scelta-tasto', '/premuta']);
  // Al più il giro fatto al rilascio e quello fatto al tasto: un gesto non apre la porta agli altri.
  expect(nuove().length).toBeLessThanOrEqual(5);
});

// #2791 — una pagina che continua a girare anche dopo il clic: il giro che arriva subito dopo non prende il posto della
// pagina scelta, col clic veloce, col tasto tenuto un attimo e con Invio.
test('su una pagina che continua a cambiare indirizzo da sola, ogni pagina scelta resta sul filo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  const scegli = 'k++;history.pushState(null,"","/scelta-"+k);document.title="Scelta "+k';
  const url = testServer.html('<!doctype html><title>Giostra</title>'
    + '<a id="scegli" href="/scelta" style="display:block;padding:20px">scegli</a><script>'
    + 'let i=0,k=0;setInterval(()=>{i++;history.pushState(null,"","/giro/"+i);document.title="Giro "+i},40);'
    + 'const a=document.getElementById("scegli");'
    + `a.onclick=()=>{${scegli};return false};a.onkeydown=(e)=>{if(e.key==="Enter"){${scegli};e.preventDefault()}};`
    + '</script>');
  const origine = new URL(url).origin;
  const scelte = () => eventi(userData).filter((e) => e.tipo === 'navigazione' && e.url.startsWith(origine))
    .map((e) => new URL(e.url).pathname).filter((p) => p.startsWith('/scelta-'));
  const page = await openTab(url);
  await page.waitForTimeout(1_500);
  const link = page.locator('#scegli');
  const gesti = [
    () => link.click(),
    async () => {
      const box = await link.boundingBox();
      await page.mouse.move(box.x + 10, box.y + 10);
      await page.mouse.down();
      await page.waitForTimeout(120);
      await page.mouse.up();
    },
    async () => { await link.focus(); await page.keyboard.press('Enter'); },
  ];
  for (let n = 0; n < 6; n++) {
    await gesti[n % 3]();
    await page.waitForTimeout(800);
  }
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  expect(scelte()).toEqual(['/scelta-1', '/scelta-2', '/scelta-3', '/scelta-4', '/scelta-5', '/scelta-6']);
});

// #1525 — in privacy ogni salto fra siti ricrea la vista della scheda: il freno è della scheda e non riparte da zero.
test('in privacy una pagina che salta da sola fra due siti lascia al più 30 visite dopo la prima', async ({ app, shell, openTab, testServer }) => {
  // Il tetto della prova è largo: il limite vero è «la pagina ha smesso di saltare», qui sotto.
  test.setTimeout(600_000);
  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await shell.evaluate(() => window.filoShell.message({
    type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } },
  }));
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .some((w) => w._filoTabs && w._filoTabs.cookieMode === 'privacy')), { timeout: 5000 }).toBe(true);
  const url = testServer.html('<!doctype html><title>Salto</title><p>salto</p><script>'
    + 'const n=Number(new URLSearchParams(location.search).get("n")||0);document.title="Salto "+n;'
    + `setTimeout(()=>{location.href=(location.hostname==="127.0.0.1"?${JSON.stringify(testServer.originPubblico)}:${JSON.stringify(testServer.origin)})+location.pathname+"?n="+(n+1)},250);`
    + '</script>');
  const percorso = new URL(url).pathname;
  await openTab(url);
  // Ogni salto ricrea la vista: il ritmo è della macchina (da 0,6 s a oltre 2 s sotto carico; sul PC dell'owner molto
  // di più). Si contano i salti finché la pagina ne fa, e ci si ferma solo se smette (#2899, #1678). 35 salti bastano:
  // senza il freno sarebbero 36 visite, col freno al più 31.
  const salti = () => app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = w._filoTabs && w._filoTabs.tabs.find((x) => /[?&]n=/.test(x.url || ''));
      if (t) return Number(new URL(t.url).searchParams.get('n')) || 0;
    }
    return 0;
  });
  const SALTI = 35;
  const FERMA_DOPO = 30_000;
  for (let n = await salti(), ultimo = n, da = Date.now(); n < SALTI; n = await salti()) {
    if (n > ultimo) { ultimo = n; da = Date.now(); }
    expect(Date.now() - da, `la pagina ha smesso di saltare a ${n} salti`).toBeLessThan(FERMA_DOPO);
    await new Promise((r) => setTimeout(r, 500));
  }
  await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
  const visite = eventi(userData).filter((e) => e.tipo === 'navigazione' && new URL(e.url).pathname === percorso);
  // La prima, aperta da Filo, più trenta senza gesto: come quando la vista resta la stessa.
  expect(visite.length).toBeGreaterThanOrEqual(30);
  expect(visite.length).toBeLessThanOrEqual(31);
});

// #1525 — sopra 256 MB il filo si fa notare una volta per avvio, e l'avviso porta dove le pagine si cancellano per periodo.
test('il filo pesante si fa notare, e l’avviso porta alla cancellazione delle pagine per periodo', async ({ app, shell, avvisi }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  // Il filo vero, con la misura del file finta: scrivere 256 MB in una prova costerebbe più di tutto il resto.
  await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const path = rq('path');
    const fsp = rq('node:fs/promises');
    const { creaFilo } = rq(path.join(rq('electron').app.getAppPath(), 'src', 'main', 'services', 'ilFilo.js'));
    const cartella = path.join(process.env.FILO_USER_DATA, 'filo-pesante');
    const file = path.join(cartella, 'eventi.jsonl');
    await creaFilo({ cartella }).registraVisita({ url: 'https://pesante.example/', titolo: 'Pesante' });
    const stat = fsp.stat;
    fsp.stat = async (p, ...resto) => {
      const s = await stat.call(fsp, p, ...resto);
      return String(p) === file ? { ...s, size: 300 * 1024 * 1024 } : s;
    };
    try {
      const f = creaFilo({ cartella });
      await f.pagine();
      await new Promise((r) => setTimeout(r, 200));
    } finally { fsp.stat = stat; }
  });
  const vista = await avvisi();
  const notifica = vista.locator('.shell-notif', { hasText: 'occupano 300 MB sul disco' });
  await expect(notifica).toBeVisible({ timeout: 10_000 });
  await vista.screenshot({ path: 'tests/.shots/1525/avviso-filo-pesante.png' });
  await notifica.locator('.shell-notif-action', { hasText: 'Cancella pagine' }).click();
  let sicurezza = null;
  await expect.poll(() => {
    sicurezza = app.windows().find((w) => w.url().startsWith('filo://security/security.html'));
    return Boolean(sicurezza);
  }, { timeout: 10_000 }).toBe(true);
  await sicurezza.waitForLoadState('domcontentloaded');
  await expect(sicurezza.locator('#sec-visite-ora')).toBeFocused({ timeout: 10_000 });
  await expect(sicurezza.locator('#sec-visite')).toBeInViewport();
  await sicurezza.screenshot({ path: 'tests/.shots/1525/sicurezza-pagine.png' });
});
