// Gli strumenti per sviluppatori sui siti (#981): spenti F12 non apre niente; accesi si aprono su una pagina del mini
// server e nella finestrella di accesso di un sito con F12, con la scorciatoia dei browser e con «Ispeziona»; mai su una
// pagina filo://; dalla console il mondo di Filo e la finestra principale non si raggiungono. Il filtro, caso per caso: tests/unit/strumentiSviluppo.test.mjs.

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { bersaglioDi } from './helpers/schede.mjs';
import { menuDi, quandoConta, stratoAperto } from './helpers/menuContestuale.mjs';
import { serviSiti } from './helpers/reteChiusa.mjs';

const HTML = `<!doctype html><html><head><title>Sito di prova</title></head><body style="padding:40px;font:16px sans-serif">
  <h1 id="titolo">Una pagina da ispezionare</h1><p id="p">Testo della pagina.</p>
  <script>window.DELLA_PAGINA = 42; console.log('ciao dalla pagina');</script></body></html>`;

// La strada delle Preferenze e della chat: salva e avvisa le pagine aperte.
const accendi = (app, enabled) => app.evaluate((_e, v) => globalThis.__filoHandlers.applySettingsUpdate({ strumentiSviluppo: { enabled: v } }), enabled);
// Solo il mondo di Filo dentro la pagina ha questi nomi: la pagina ha un chrome finto, non SN_MSG.
const SEGNO_DI_FILO = 'typeof globalThis.SN_MSG === "object" || typeof globalThis.__snSetContextMenuHandler === "function" ? "filo" : "pagina"';

// Il webContents della scheda, nel main, dal bersaglio DevTools della sua Page.
async function nellaScheda(app, page, fn, arg) {
  const id = await bersaglioDi(page);
  return app.evaluate((electron, { id, sorgente, arg }) => {
    const wc = electron.webContents.getAllWebContents().find((w) => { try { return w.getOrCreateDevToolsTargetId() === id; } catch (_) { return false; } });
    // eslint-disable-next-line no-new-func
    return wc ? new Function('wc', 'arg', 'electron', `return (${sorgente})(wc, arg, electron);`)(wc, arg, electron) : '__senza_scheda__';
  }, { id, sorgente: fn.toString(), arg });
}

// Con la finestra degli strumenti di Filo isDevToolsOpened() resta false: aperti = la sua finestra viva, legata alla scheda.
const aperti = (app, page) => nellaScheda(app, page, (wc, _a, electron) => electron.BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w._filoStrumentiDi === wc && /^devtools:/.test(w.webContents.getURL())));

// Un tasto come lo manda il sistema: passa da before-input-event, prima della pagina.
const premi = (app, page, keyCode, modifiers = []) => nellaScheda(app, page, (wc, a) => {
  wc.sendInputEvent({ type: 'keyDown', keyCode: a.keyCode, modifiers: a.modifiers });
  wc.sendInputEvent({ type: 'keyUp', keyCode: a.keyCode, modifiers: a.modifiers });
  return true;
}, { keyCode, modifiers });

const scorciatoia = process.platform === 'darwin' ? ['I', ['meta', 'alt']] : ['I', ['control', 'shift']];

// Un comando dalla finestra degli strumenti, per la stessa strada della console; torna la risposta che gli strumenti ricevono.
async function dagliStrumenti(app, page, msg) {
  return nellaScheda(app, page, async (wc, m) => {
    const dt = wc.devToolsWebContents;
    if (!dt) return { assenti: true };
    return dt.executeJavaScript(`new Promise((ok) => {
      const api = window.InspectorFrontendAPI;
      const orig = api.dispatchMessage;
      const fine = (x) => { api.dispatchMessage = orig; ok(x); };
      api.dispatchMessage = function (s) {
        try { const o = JSON.parse(s); if (o.id === ${m.id}) { fine(o); } } catch (_) {}
        return orig.apply(this, arguments);
      };
      InspectorFrontendHost.sendMessageToBackend(${JSON.stringify(JSON.stringify(m))});
      setTimeout(() => fine({ scaduto: true }), 4000);
    })`);
  }, msg);
}

// L'elemento scelto negli strumenti, come lo vede la console ($0): l'id, '' se nessuno.
const selezionato = async (app, page) => (await dagliStrumenti(app, page, { id: 800500 + Math.floor(Math.random() * 1000),
  method: 'Runtime.evaluate', params: { expression: '$0 ? $0.id : ""', includeCommandLineAPI: true, returnByValue: true } }))
  ?.result?.result?.value;

test('spenti di serie: F12 e la scorciatoia non aprono niente', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await premi(app, page, 'F12');
  await premi(app, page, ...scorciatoia);
  await page.waitForTimeout(800);
  expect(await aperti(app, page)).toBe(false);
});

test('accesi: F12 li apre sul sito e li richiude, la scorciatoia dei browser anche, spegnerli li chiude', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  const t0 = Date.now();
  await premi(app, page, 'F12');
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  console.log(`[misura] F12 → strumenti aperti in ${Date.now() - t0} ms`);
  // La finestra degli strumenti mostra la pagina: la console risponde nel suo mondo.
  await expect.poll(async () => (await dagliStrumenti(app, page, { id: 800001, method: 'Runtime.evaluate',
    params: { expression: 'document.title + "|" + window.DELLA_PAGINA', returnByValue: true } }))?.result?.result?.value,
  { timeout: 10_000 }).toBe('Sito di prova|42');
  mkdirSync('tests/.shots', { recursive: true });
  const finestra = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => /^devtools:/.test(w.webContents.getURL())).length);
  expect(finestra).toBe(1);
  const devtools = app.windows().find((w) => w.url().startsWith('devtools:'));
  if (devtools) await devtools.screenshot({ path: 'tests/.shots/strumenti-sviluppo-finestra.png' });

  await premi(app, page, 'F12');
  await expect.poll(() => aperti(app, page)).toBe(false);
  await premi(app, page, ...scorciatoia);
  await expect.poll(() => aperti(app, page)).toBe(true);
  await accendi(app, false);
  await expect.poll(() => aperti(app, page)).toBe(false);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && /^devtools:/.test(w.webContents.getURL())).length)).toBe(0);
});

test('dalla console non si raggiunge niente di Filo: né il suo mondo nella pagina né la finestra principale', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  // I mondi di Filo nella pagina esistono e si riconoscono: visti dal main, senza passare dagli strumenti.
  const mondiDiFilo = await nellaScheda(app, page, async (wc, segno) => {
    const d = wc.debugger;
    const contesti = [];
    const ascolta = (_e, metodo, p) => { if (metodo === 'Runtime.executionContextCreated') contesti.push(p.context.id); };
    d.on('message', ascolta);
    // Sulle pagine dei siti il debugger della scheda è già agganciato da Filo (i worker della guardia): si usa e si lascia.
    const nostro = !d.isAttached();
    if (nostro) d.attach('1.3');
    await d.sendCommand('Runtime.enable');
    const filo = [];
    for (const id of contesti) {
      const r = await d.sendCommand('Runtime.evaluate', { contextId: id, expression: segno, returnByValue: true }).catch(() => null);
      if (r && r.result && r.result.value === 'filo') filo.push(id);
    }
    d.removeListener('message', ascolta);
    if (nostro) d.detach();
    else await d.sendCommand('Runtime.disable').catch(() => {});
    return filo;
  }, SEGNO_DI_FILO);
  expect(mondiDiFilo.length).toBeGreaterThan(0);

  await accendi(app, true);
  await premi(app, page, 'F12');
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => (await dagliStrumenti(app, page, { id: 800010, method: 'Runtime.evaluate',
    params: { expression: SEGNO_DI_FILO, returnByValue: true } }))?.result?.result?.value, { timeout: 10_000 }).toBe('pagina');
  // Quei mondi, per numero come farebbe chi conosce il protocollo, e ogni altro contesto: Filo non risponde in nessuno.
  const visti = [];
  for (const c of [...new Set([...mondiDiFilo, ...Array.from({ length: 12 }, (_x, i) => i + 1)])]) {
    const r = await dagliStrumenti(app, page, { id: 800100 + c, method: 'Runtime.evaluate',
      params: { contextId: c, expression: SEGNO_DI_FILO, returnByValue: true } });
    visti.push(r?.result?.result?.value ?? (r?.error ? 'rifiutato' : 'niente'));
  }
  expect(visti).not.toContain('filo');
  for (const c of mondiDiFilo) {
    const r = await dagliStrumenti(app, page, { id: 800300 + c, method: 'Runtime.evaluate', params: { contextId: c, expression: '1' } });
    expect(r.error?.message || '').toMatch(/mondo della pagina/);
  }
  // La finestra principale ha un suo bersaglio: agganciarsi da qui è rifiutato.
  const shell = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return w.webContents.getOrCreateDevToolsTargetId();
  });
  const aggancio = await dagliStrumenti(app, page, { id: 800200, method: 'Target.attachToTarget', params: { targetId: shell, flatten: true } });
  expect(aggancio.error?.message || '').toMatch(/mondo della pagina/);
  const elenco = await dagliStrumenti(app, page, { id: 800201, method: 'Target.getTargets', params: {} });
  expect(elenco.error?.message || '').toMatch(/mondo della pagina/);
});

test('«Ispeziona» nel tasto destro c\'è solo con gli strumenti accesi e li apre sul sito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  const voce = '.sn-menu-griglia .sn-menu-row-btn[aria-label="Ispeziona"]';
  await page.locator('#titolo').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  await expect(menuDi(page).locator(voce)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await accendi(app, true);
  await page.locator('#titolo').click({ button: 'right' });
  const menu = menuDi(page);
  // Dietro il «+», come le altre voci di rado. La foto prima delle attese: su main fa da «prima».
  await quandoConta(app, page, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  await page.waitForTimeout(300);
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/strumenti-sviluppo-ispeziona.png' });
  await expect(menu.locator(voce)).toBeVisible();
  await quandoConta(app, page, voce);
  await menu.locator(voce).click();
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  // L'elemento sotto il puntatore è quello scelto negli strumenti: $0 della console (#981.1).
  await expect.poll(() => selezionato(app, page), { timeout: 15_000 }).toBe('titolo');
});

test('F12 col fuoco sulla barra della finestra apre e chiude gli strumenti della scheda davanti', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  const dallaBarra = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.focus();
    w.webContents.focus();
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
    w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F12' });
    return w.webContents.isFocused();
  });
  expect(await dallaBarra(), 'il tasto arriva alla barra, non alla pagina').toBe(true);
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await dallaBarra();
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(false);
});

test('dal menu aperto da tastiera «Ispeziona» apre gli strumenti', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, HTML);
  await accendi(app, true);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Shift+F10');
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu[role=menu]')).toBeVisible();
  await quandoConta(app, page, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  const voce = '.sn-menu-griglia .sn-menu-row-btn[aria-label="Ispeziona"]';
  await quandoConta(app, page, voce);
  await menu.locator(voce).click();
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
});

// La finestrella di accesso che un sito apre: una pagina web come le schede (#981.1).
const FINTA = 'https://login.sito-finto.it/login';
const FINTA_HTML = '<title>Accedi</title><body style="padding:40px"><h1 id="t">Accedi</h1><input type="password"></body>';
const bottone = (u) => `<title>Negozio</title><button id="b" style="width:220px;height:60px"
  onclick="window.open(${JSON.stringify(u).replace(/"/g, '&quot;')},'login','width=420,height=520')">Accedi con…</button>`;

async function apriFinestrella(app, openTab, testServer) {
  await serviSiti(app, { 'login.sito-finto.it/login': FINTA_HTML }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  await accendi(app, true);
  const page = await testServer.openReady(openTab, bottone(FINTA));
  await page.click('#b');
  await expect.poll(() => app.windows().some((p) => p.url().includes('sito-finto')), { timeout: 10_000 }).toBe(true);
  const popup = app.windows().find((p) => p.url().includes('sito-finto'));
  await popup.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  return popup;
}

test('nella finestrella di accesso F12 e la scorciatoia dei browser aprono e chiudono i suoi strumenti', async ({ app, openTab, testServer }) => {
  const popup = await apriFinestrella(app, openTab, testServer);
  await premi(app, popup, 'F12');
  await expect.poll(() => aperti(app, popup), { timeout: 10_000 }).toBe(true);
  // Gli strumenti mostrano la finestrella, non la scheda che l'ha aperta.
  await expect.poll(async () => (await dagliStrumenti(app, popup, { id: 800401, method: 'Runtime.evaluate',
    params: { expression: 'location.hostname', returnByValue: true } }))?.result?.result?.value, { timeout: 10_000 }).toBe('login.sito-finto.it');
  await premi(app, popup, 'F12');
  await expect.poll(() => aperti(app, popup)).toBe(false);
  await premi(app, popup, ...scorciatoia);
  await expect.poll(() => aperti(app, popup), { timeout: 10_000 }).toBe(true);
  // Chiusa la finestrella, i suoi strumenti se ne vanno con lei.
  await popup.close();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && /^devtools:/.test(w.webContents.getURL())).length), { timeout: 10_000 }).toBe(0);
});

test('nella finestrella di accesso «Ispeziona» apre i suoi strumenti sull\'elemento cliccato', async ({ app, openTab, testServer }) => {
  const popup = await apriFinestrella(app, openTab, testServer);
  await popup.locator('#t').click({ button: 'right' });
  // Il menu sta nello strato della finestrella, non in quello della finestra con le schede.
  let strato = null;
  await expect.poll(async () => Boolean(strato = await stratoAperto(app)), { timeout: 10_000 }).toBe(true);
  const menu = menuDi(strato);
  await quandoConta(app, strato, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  const voce = '.sn-menu-griglia .sn-menu-row-btn[aria-label="Ispeziona"]';
  await quandoConta(app, strato, voce);
  await menu.locator(voce).click();
  await expect.poll(() => aperti(app, popup), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => selezionato(app, popup), { timeout: 15_000 }).toBe('t');
});

test('mai su una pagina di Filo, e una scheda che va su filo:// li chiude', async ({ app, openTab, testServer }) => {
  await accendi(app, true);
  const interna = await openTab('filo://preferences/preferences.html');
  await interna.waitForLoadState('domcontentloaded');
  await premi(app, interna, 'F12');
  await premi(app, interna, ...scorciatoia);
  await interna.waitForTimeout(800);
  expect(await aperti(app, interna)).toBe(false);
  expect(await nellaScheda(app, interna, (wc, _a, electron) => process.mainModule.require(process.mainModule.require('node:path')
    .join(electron.app.getAppPath(), 'src', 'main', 'strumentiSviluppo.js')).apri(wc))).toBe(false);
  // Nemmeno la finestra principale.
  expect(await app.evaluate(({ BrowserWindow, app: a }) => process.mainModule.require(process.mainModule.require('node:path')
    .join(a.getAppPath(), 'src', 'main', 'strumentiSviluppo.js')).apri(BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents))).toBe(false);

  const page = await testServer.openReady(openTab, HTML);
  await premi(app, page, 'F12');
  await expect.poll(() => aperti(app, page), { timeout: 10_000 }).toBe(true);
  await page.evaluate(() => { location.href = 'filo://preferences/preferences.html'; });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && /^devtools:/.test(w.webContents.getURL())).length), { timeout: 10_000 }).toBe(0);
});

test('l\'interruttore in Preferenze → Avanzate li accende, coi tasti scritti nell\'hover', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  // La foto per prima: su main fa da «prima».
  await pref.locator('#sec-funzioni').scrollIntoViewIfNeeded();
  mkdirSync('tests/.shots', { recursive: true });
  await pref.locator('#sec-funzioni').screenshot({ path: 'tests/.shots/strumenti-sviluppo-preferenze.png' });
  const casella = pref.locator('#strumentiSviluppo');
  await expect(casella).not.toBeChecked();
  const titolo = await pref.locator('#strumentiSviluppoRiga').getAttribute('title');
  expect(titolo).toContain('F12');
  expect(titolo).toContain(process.platform === 'darwin' ? 'Cmd+Alt+I' : 'Ctrl+Shift+I');
  expect(titolo).toMatch(/incollare un comando nella console/);
  await casella.check();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).strumentiSviluppo.enabled)).toBe(true);
  await casella.uncheck();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).strumentiSviluppo.enabled)).toBe(false);
});
