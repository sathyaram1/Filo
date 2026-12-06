// Verifica #2820.1 giro 1: la carta dell'Editor della home incognito segue i salvataggi in memoria.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots/verifica-2820.1';

async function finestraCon(app, prova) {
  const scadenza = Date.now() + 15_000;
  while (Date.now() < scadenza) {
    for (const w of app.windows()) {
      let ok = false;
      try { ok = await prova(w); } catch (_) {}
      if (ok) { await w.waitForLoadState('domcontentloaded'); return w; }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}

// Apre una finestra incognito e segna la sua home con un'etichetta, così le due home incognito si distinguono.
async function homeIncognito(app, shell, etichetta) {
  const prima = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((x) => x._filoIncognito).map((x) => x.id));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }, { prima, etichetta }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && !prima.includes(x.id));
    const t = w && w._filoTabs && w._filoTabs.tabs[0];
    if (!t || !t.view || !String(t.view.webContents.getURL()).startsWith('filo://newtab')) return false;
    try { await t.view.webContents.executeJavaScript(`document.documentElement.dataset.prova = ${JSON.stringify(etichetta)}; true`); } catch (_) { return false; }
    w._provaEtichetta = etichetta;
    return true;
  }, { prima, etichetta }), { timeout: 10_000 }).toBe(true);
  const h = await finestraCon(app, async (w) => w.url().startsWith('filo://newtab')
    && await w.evaluate((e) => document.documentElement.dataset.prova === e, etichetta).catch(() => false));
  await expect(h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-stato')).toHaveText('nessun documento', { timeout: 15_000 });
  return h;
}

const tabsDi = (app, etichetta) => ({
  apri: (url) => app.evaluate(({ BrowserWindow }, { etichetta, url }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._provaEtichetta === etichetta);
    w._filoTabs.openTab(url, { activate: true });
  }, { etichetta, url }),
  chiudiEditor: () => app.evaluate(({ BrowserWindow }, etichetta) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._provaEtichetta === etichetta)._filoTabs;
    const t = tm.tabs.find((x) => x.url.startsWith('filo://editor/'));
    if (t) tm.closeTab(t.id);
    return !!t;
  }, etichetta),
  haEditor: () => app.evaluate(({ BrowserWindow }, etichetta) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._provaEtichetta === etichetta)._filoTabs;
    return tm.tabs.some((x) => x.url.startsWith('filo://editor/'));
  }, etichetta),
});

test('due finestre incognito: la home davanti in una vede il documento scritto nell\'altra', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const normale = await openTab('filo://newtab/');
  await normale.evaluate(() => {
    window.__annunci = 0;
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'editor_documenti_cambiati') window.__annunci++; });
  });
  const hA = await homeIncognito(app, shell, 'A');
  await homeIncognito(app, shell, 'B');
  const B = tabsDi(app, 'B');
  await B.apri('filo://editor/editor.html');
  const ed = await finestraCon(app, async (w) => w.url().startsWith('filo://editor/'));
  await ed.waitForSelector('#doc');
  await ed.locator('#doc').click();
  await ed.keyboard.type('Scritto nella finestra B');
  const t0 = Date.now();
  await expect(hA.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-stato')).toHaveText('1 documento', { timeout: 5000 });
  console.log('[verifica] carta A aggiornata in', Date.now() - t0, 'ms');
  mkdirSync(SHOTS, { recursive: true });
  await hA.screenshot({ path: `${SHOTS}/due-incognito-A.png` });
  expect(await normale.evaluate(() => window.__annunci)).toBe(0);
  await expect(normale.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-stato')).toHaveText('nessun documento');
});

test('incognito, durata normale del velo: l\'editor chiuso appena compare, la carta conta il documento', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await homeIncognito(app, shell, 'C');
  const C = tabsDi(app, 'C');
  await h.fill('#input', 'Chiuso subito');
  await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
  await expect.poll(() => C.haEditor(), { timeout: 8000, intervals: [10] }).toBe(true);
  expect(await C.chiudiEditor()).toBe(true);
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  await expect(carta.locator('.dash-carta-stato')).toHaveText('1 documento', { timeout: 4000 });
  await expect(carta.locator('.dash-carta-az.principale')).toHaveText('Apri l’Editor');
  // Il testo non si è perso: l'Editor riaperto lo ha.
  await C.apri('filo://editor/editor.html');
  const ed = await finestraCon(app, async (w) => w.url().startsWith('filo://editor/'));
  await expect.poll(() => ed.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('filo.editor.collection')).files.some((f) => JSON.stringify(f.content).includes('Chiuso subito')); } catch (_) { return false; }
  }), { timeout: 8000 }).toBe(true);
});

for (const modo of ['normale', 'incognito']) {
  test(`esplora ${modo}: editor chiuso appena compare, dove finisce il testo`, async ({ app, shell, openTab }) => {
    test.setTimeout(90_000);
    let h;
    if (modo === 'incognito') h = await homeIncognito(app, shell, 'E');
    else {
      h = await openTab('filo://newtab/');
      await h.evaluate(() => { document.documentElement.dataset.prova = 'E'; });
      await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._provaEtichetta = 'E'; });
      await expect(h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-stato')).toHaveText('nessun documento', { timeout: 15_000 });
    }
    const E = tabsDi(app, 'E');
    await h.fill('#input', 'Chiuso subito');
    await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-az.principale').click();
    await expect.poll(() => E.haEditor(), { timeout: 8000, intervals: [10] }).toBe(true);
    expect(await E.chiudiEditor()).toBe(true);
    await h.waitForTimeout(3000);
    const stato = await h.locator('#tieni .dash-carta[data-tipo="editor"] .dash-carta-stato').innerText();
    const campo = await h.locator('#input').inputValue();
    await E.apri('filo://editor/editor.html');
    const ed = await finestraCon(app, async (w) => w.url().startsWith('filo://editor/'));
    await ed.waitForSelector('#doc');
    await ed.waitForTimeout(1500);
    const nelDoc = await ed.evaluate(() => {
      try { return JSON.parse(localStorage.getItem('filo.editor.collection')).files.map((f) => JSON.stringify(f.content).slice(0, 200)); } catch (e) { return String(e); }
    });
    console.log(`[esplora ${modo}]`, JSON.stringify({ stato, campo, nelDoc }));
  });
}

test('incognito: due documenti in fila dal campo, la carta li conta tutti e due senza cambiare scheda', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const h = await homeIncognito(app, shell, 'D');
  const D = tabsDi(app, 'D');
  const carta = h.locator('#tieni .dash-carta[data-tipo="editor"]');
  for (const [i, testo] of ['Primo', 'Secondo'].entries()) {
    await h.fill('#input', testo);
    await carta.locator('.dash-carta-az.principale').click();
    await expect.poll(() => D.haEditor(), { timeout: 8000, intervals: [10] }).toBe(true);
    const ed = await finestraCon(app, async (w) => w.url().startsWith('filo://editor/'));
    await expect.poll(() => ed.locator('#doc').innerText(), { timeout: 8000, intervals: [20] }).toContain(testo);
    expect(await D.chiudiEditor()).toBe(true);
    await expect(carta.locator('.dash-carta-stato')).toHaveText(i ? '2 documenti' : '1 documento', { timeout: 4000 });
  }
});
