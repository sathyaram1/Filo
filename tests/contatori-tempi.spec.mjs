// I tempi di risposta dei contatori (#3181) nell'app vera: un clic su un pezzo di Filo col suo nome e una fascia, uno
// senza nome come «altro», niente da una pagina web; l'apertura di una pagina interna prima e dopo; le attese fra viste;
// spenti e in incognito niente; la misura non pesa sul clic. Forma, privacy e invio: tests/unit/contatoriTempi.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from './helpers/riquadri.mjs';

const FASCIA = /:(ms50|ms100|ms200|ms500|s1|s2|oltre)$/;

// I tempi delle ore in memoria, sommati.
const tempi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = { gesti: {}, attese: {}, ram: '', core: '' };
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const c of ['gesti', 'attese']) for (const [k, n] of Object.entries(ora.tempi[c] || {})) out[c][k] = (out[c][k] || 0) + n;
    out.ram = ora.tempi.ram;
    out.core = ora.tempi.core;
  }
  return out;
});
const quante = (mappa, prefisso) => Object.entries(mappa).filter(([k]) => k.startsWith(prefisso)).reduce((a, [, n]) => a + n, 0);
const tutte = (t) => Object.values(t.gesti).reduce((a, n) => a + n, 0) + Object.values(t.attese).reduce((a, n) => a + n, 0);
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  return { attiva: (t.tabs.find((x) => x.id === t.activeId) || {}).url || '', urls: t.tabs.map((x) => x.url) };
});
const chiudiAttiva = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  t.closeTab(t.activeId);
});
// Una pagina di Filo già aperta, trovata fra le finestre di Playwright.
async function trovaPagina(app, prova, timeout = 10_000) {
  const fine = Date.now() + timeout;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}

test('un clic con identificatore si conta col suo nome e una fascia, uno senza come «altro», uno in una pagina web niente', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await shell.locator('#tab-new').click();
  await expect.poll(async () => quante((await tempi(app)).gesti, 'shell.schede.nuova:clic:'), { timeout: 10_000 }).toBe(1);
  const t1 = await tempi(app);
  expect(Object.keys(t1.gesti).find((k) => k.startsWith('shell.schede.nuova:clic:'))).toMatch(FASCIA);
  expect(t1.ram, 'la classe del PC accanto alle misure').toMatch(/^(g4|g8|g16|g32|oltre)$/);
  expect(t1.core).toMatch(/^(c2|c4|c8|c16|oltre)$/);

  // La cronologia non dà nomi ai suoi pezzi: il clic conta come «history.altro».
  const storia = await openTab('filo://history/');
  await storia.locator('body').click({ position: { x: 4, y: 4 } });
  await expect.poll(async () => quante((await tempi(app)).gesti, 'history.altro:clic:'), { timeout: 10_000 }).toBe(1);
  // Un clic che fa lavorare la pagina 300 ms finisce nella sua fascia, non fra quelli immediati.
  await storia.evaluate(() => {
    const b = document.createElement('button');
    b.id = '__lento';
    b.style.cssText = 'position:fixed;left:20px;top:20px;width:120px;height:40px;z-index:99999';
    b.addEventListener('click', () => { const t = performance.now(); while (performance.now() - t < 300) { /* lavoro */ } });
    document.body.appendChild(b);
  });
  await storia.locator('#__lento').click();
  await expect.poll(async () => quante((await tempi(app)).gesti, 'history.altro:clic:ms500') + quante((await tempi(app)).gesti, 'history.altro:clic:s1'), { timeout: 10_000 }).toBe(1);

  // Dentro una pagina web non si misura niente: né il clic, né il tasto, né il nome del sito.
  const sito = await openTab(testServer.html('<title>BANCA</title><button id="b" style="width:200px;height:80px">premi</button><input id="c">'));
  await sito.waitForSelector('#b');
  const prima = await tempi(app);
  await sito.locator('#b').click();
  await sito.locator('#c').click();
  await sito.keyboard.type('segreto');
  await new Promise((r) => setTimeout(r, 3500));
  const dopo = await tempi(app);
  expect(Object.keys(dopo.gesti).filter((k) => !(k in prima.gesti)), 'la pagina web non lascia chiavi nuove').toEqual([]);
  expect(quante(dopo.gesti, ''), 'né conti in più').toBe(quante(prima.gesti, ''));
  expect(JSON.stringify(dopo)).not.toMatch(/BANCA|segreto|127\.0\.0\.1|localhost/);
});

test('l’apertura di una pagina interna dalla home: la prima volta e la seconda sono due misure distinte', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await openTab('filo://newtab/');
  const scrivi = async (t) => { const i = home.locator('#input'); await i.fill(t); await i.press('Enter'); };
  await scrivi('/editor');
  await expect.poll(() => schede(app).then((s) => s.attiva)).toMatch(/^filo:\/\/editor\//);
  await expect.poll(async () => quante((await tempi(app)).attese, 'pagina:editor:prima:'), { timeout: 15_000 }).toBe(2);
  const t1 = await tempi(app);
  expect(quante(t1.attese, 'pagina:editor:prima:nuova:disegno:'), 'fino al primo disegno').toBe(1);
  expect(quante(t1.attese, 'pagina:editor:prima:nuova:usabile:'), 'fino a quando si usa').toBe(1);
  expect(quante(t1.attese, 'pagina:editor:dopo:')).toBe(0);

  await chiudiAttiva(app);
  await expect.poll(() => schede(app).then((s) => s.urls.some((u) => u.startsWith('filo://editor/')))).toBe(false);
  const home2 = await trovaPagina(app, (u) => u.startsWith('filo://newtab'));
  await home2.locator('#input').fill('/editor');
  await home2.locator('#input').press('Enter');
  await expect.poll(async () => quante((await tempi(app)).attese, 'pagina:editor:dopo:'), { timeout: 15_000 }).toBe(2);
  const t2 = await tempi(app);
  expect(quante(t2.attese, 'pagina:editor:prima:'), 'la prima resta una').toBe(2);
  for (const k of Object.keys(t2.attese).filter((x) => x.startsWith('pagina:'))) expect(k).toMatch(FASCIA);
});

test('le attese fra viste: scheda nuova, ritorno su una scheda con la sua età, menu del tasto destro aperto e chiuso', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const sito = await openTab(testServer.html('<title>UNO</title><p id="p" style="height:300px">testo</p>'));
  await sito.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await shell.locator('#tab-new').click();
  await expect.poll(async () => quante((await tempi(app)).attese, 'scheda_nuova:'), { timeout: 10_000 }).toBe(1);

  // Torna sulla scheda del sito: la sua età è meno di un minuto, e l'attesa arriva fino al suo fotogramma.
  await shell.locator('.tab', { hasText: 'UNO' }).click();
  await expect.poll(async () => quante((await tempi(app)).attese, 'cambio_scheda:m1:'), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);

  await sito.locator('#p').click({ button: 'right' });
  await expect.poll(async () => quante((await tempi(app)).attese, 'menu:apri:'), { timeout: 10_000 }).toBe(1);
  await sito.keyboard.press('Escape');
  await expect.poll(async () => quante((await tempi(app)).attese, 'menu:chiudi:'), { timeout: 10_000 }).toBe(1);
  expect(JSON.stringify(await tempi(app))).not.toMatch(/UNO|127\.0\.0\.1/);
});

test('spenti e in incognito: nessuna misura nell’ora', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ contatori: { attivi: false } }); });
  await expect.poll(() => app.evaluate(() => globalThis.SN_CONTATORI_MAIN.accesi())).toBe(false);
  const n = (await schede(app)).urls.length;
  await shell.locator('#tab-new').click();
  await expect.poll(() => schede(app).then((s) => s.urls.length)).toBe(n + 1);
  const storia = await openTab('filo://history/');
  await storia.locator('body').click({ position: { x: 4, y: 4 } });
  await new Promise((r) => setTimeout(r, 3500));
  expect(tutte(await tempi(app)), 'spenti non si misura niente').toBe(0);
  expect(await app.evaluate(() => globalThis.SN_CONTATORI_MAIN.controlla())).toBe('spenti');

  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ contatori: { attivi: true } }); });
  await expect.poll(() => app.evaluate(() => globalThis.SN_CONTATORI_MAIN.accesi())).toBe(true);
  await shell.evaluate(() => window.filoShell.openIncognito());
  const incog = await trovaPagina(app, (u) => u.includes('incognito=1'), 15_000);
  await incog.waitForFunction(() => document.documentElement.dataset.incognito === '1', null, { timeout: 10_000 });
  await incog.locator('#tab-new').click();
  await incog.evaluate(() => window.filoShell.tabs.open('filo://history/'));
  await new Promise((r) => setTimeout(r, 3500));
  expect(tutte(await tempi(app)), 'una finestra in incognito non lascia misure').toBe(0);
});

test('la misura non pesa: lo stesso giro di clic a misura accesa e spenta', async ({ openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://history/');
  await page.waitForFunction(() => !!window.SN_TEMPI_RISPOSTA);
  // Dal clic al gestore del bottone: dentro c'è tutto quello che gira prima di lui, ascoltatori della misura compresi.
  await page.evaluate(() => {
    window.__lavoro = [];
    const b = document.createElement('button');
    b.id = '__giro';
    b.textContent = 'giro';
    b.style.cssText = 'position:fixed;left:20px;top:20px;width:120px;height:40px;z-index:99999';
    for (const t of ['pointerdown', 'pointerup', 'click']) b.addEventListener(t, (ev) => { window.__lavoro.push(performance.now() - ev.timeStamp); });
    document.body.appendChild(b);
  });
  const giro = async () => {
    await page.evaluate(() => { window.__lavoro = []; });
    for (let i = 0; i < 30; i++) await page.locator('#__giro').click();
    await page.waitForFunction(() => window.__lavoro.length >= 90, null, { timeout: 10_000 });
    return page.evaluate(() => window.__lavoro.slice().sort((a, b) => a - b)[Math.floor(window.__lavoro.length / 2)]);
  };
  const accesa = await giro();
  await page.evaluate(() => window.SN_TEMPI_RISPOSTA.spegni());
  const spenta = await giro();
  console.log(`dal gesto al gestore, mediana: misura accesa ${accesa.toFixed(3)} ms, spenta ${spenta.toFixed(3)} ms`);
  expect(accesa - spenta, 'la misura aggiunge meno di un millisecondo a un gesto').toBeLessThan(1);
});
